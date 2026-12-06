import { sharedTimeClient } from "./shared-time-client";
import { hasOverlappingCalendarBooking, reconcileSharedTimeCalendar, sharedTimeSlot } from "./shared-time-calendar";
import type { calendar_v3 } from "googleapis";
import { z } from "zod";
import { bookingState, calendarMonthBounds, classifyEventType, slotTypeProperties, toDateString, toTimeString } from "./calendar-slot-state";
import { giftSlotSchema } from "../shop/gift-ticket-contract";
import { GROUP_MAX_GUESTS } from "./group-reservation-constants";
import { giftCalendarInput } from "./gift-calendar-contract";

type Event = calendar_v3.Schema$Event;
type Slot = z.infer<typeof giftSlotSchema>;
type Booking = Extract<z.infer<typeof giftCalendarInput>, { action: "confirm" | "observe" | "release" | "cancel-trial" | "cancel" }>;
export interface GiftCalendarEvents {
  list(from: string, to: string): Promise<Event[]>;
  patch(id: string, etag: string, patch: Event): Promise<void>;
}
const privateType = "プライベート焙煎体験";
const groupType = "グループ焙煎体験";
type TicketExperience = typeof privateType | typeof groupType;
export const giftCalendarTrial = {
  id: "misoca-gift-calendar-trial-20261228",
  ordinaryId: "misoca-gift-ordinary-trial-20261228",
  title: "【動作試験・利用不可】焙煎体験ギフト予約",
  day: "2026-12-28",
  starts: ["02:00", "04:00"],
  eventIds: ["a2026122802", "a2026122803"],
  property: "misocaGiftCalendarTrial",
} as const;
export function isGiftCalendarTrialSlot(slot: Slot) {
  return slot.day === giftCalendarTrial.day && giftCalendarTrial.starts.some(start => start === slot.start);
}
const bookedTitle = (type:TicketExperience) => type === groupType ? "満席｜グループ焙煎体験チケット" : "予約済み｜焙煎体験ギフト券";
const markerKey = "misocaRoastGiftBooking";
const priorTitle = "misocaRoastGiftPriorTitle";
const priorType = "misocaRoastGiftPriorType";
const guestKey = "misocaRoastGiftGuests";
export class GiftCalendarConflict extends Error {}
const own = (event: Event, id: string) => event.extendedProperties?.private?.[markerKey] === id;
const marked = (event: Event) => Boolean(event.extendedProperties?.private?.[markerKey]);
const asSlot = (event: Event) => event.start?.dateTime && giftSlotSchema.safeParse({
  day: toDateString(event.start.dateTime), start: toTimeString(event.start.dateTime),
});
const same = (a: Slot, b: Slot) => a.day === b.day && a.start === b.start;
const open = (event: Event,type:TicketExperience) => Boolean(event.id && event.etag && !marked(event) && !event.recurringEventId
  && bookingState(event).state === "open" && classifyEventType(event) === type);
const matches = (event: Event, booking: Booking,type:TicketExperience) => own(event, booking.bookingId)
  && event.summary === bookedTitle(type) && !event.recurringEventId && !event.attendees?.length && event.extendedProperties?.private?.[guestKey] === String(booking.guests);

async function availableSlots(list: GiftCalendarEvents["list"], at: number, isAvailable: (event: Event) => boolean, competes: (event: Event) => boolean) {
  const local = new Date(at + 9 * 60 * 60 * 1000);
  const from = calendarMonthBounds(local.getUTCFullYear(), local.getUTCMonth() + 1).timeMin;
  const next = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1));
  next.setUTCMonth(next.getUTCMonth() + 1);
  const to = calendarMonthBounds(next.getUTCFullYear(), next.getUTCMonth() + 1).timeMax;
  const counts = new Map<string, number>();
  const slots: Slot[] = [];
  for (const event of await list(from, to)) {
    const value = asSlot(event);
    if (!value || !value.success) continue;
    const key = value.data.day + value.data.start;
    if (competes(event)) counts.set(key, (counts.get(key) ?? 0) + 1);
    if (isAvailable(event) && Date.parse(event.start?.dateTime ?? "") > at) slots.push(value.data);
  }
  return slots.filter(slot => counts.get(slot.day + slot.start) === 1)
    .sort((a, b) => (a.day + a.start).localeCompare(b.day + b.start)).slice(0, 30);
}

const regularEvent = (event: Event) => !event.extendedProperties?.private?.[giftCalendarTrial.property];

export function listGiftAvailableSlots(list: GiftCalendarEvents["list"], at = Date.now(),type:TicketExperience=privateType) {
  return availableSlots(list, at, event => regularEvent(event) && open(event,type),
    event => regularEvent(event) && classifyEventType(event) === type);
}

export function createGiftCalendar(events: GiftCalendarEvents, now = Date.now, trial = false, experience?:"group") {
  if (trial && experience) throw Error("GIFT_CALENDAR_TRIAL_SCOPE_INVALID");
  const type=experience==="group" ? groupType : privateType;
  const shared = () => trial ? null : sharedTimeClient();
  const claimSlot=(slot:NonNullable<ReturnType<typeof sharedTimeSlot>>) =>
    experience==="group" ? {...slot,eventId:"prepaid-"+slot.eventId} : slot;
  async function settleShared(event: Event, input: Booking, action: "confirmed" | "released") {
    const client = shared();
    if (!client) return;
    const slot = sharedTimeSlot(event);
    if (!slot) throw Error("SHARED_TIME_INVALID_SLOT");
    const claim=claimSlot(slot);
    const current = await client.action("read",claim,input.bookingId);
    // A booking created before rollout has no D1 claim.
    if (current !== null && await client.action(action,claim,input.bookingId) !== action) {
      throw Error("SHARED_TIME_UNCONFIRMED");
    }
    const from = new Date(Date.parse(slot.day + "T00:00:00+09:00") + slot.start * 60_000).toISOString();
    const to = new Date(Date.parse(slot.day + "T00:00:00+09:00") + slot.end * 60_000).toISOString();
    await reconcileSharedTimeCalendar(await events.list(from, to), slot, client.blocked, events.patch);
  }
  const matchesTrial = (event: Event) => event.summary === giftCalendarTrial.title
    && event.extendedProperties?.private?.[giftCalendarTrial.property] === giftCalendarTrial.id
    && !event.recurringEventId && !event.attendees?.length;
  const permittedEvent = (event: Event) => trial ? matchesTrial(event) : regularEvent(event);
  const isOpen = (event: Event) => trial ? Boolean(event.id && event.etag && matchesTrial(event) && !marked(event)) : open(event,type);
  const isBooked = (event: Event, input: Booking) => trial
    ? matchesTrial(event) && own(event, input.bookingId) && event.extendedProperties?.private?.[guestKey] === String(input.guests)
    : matches(event,input,type);
  const allowed = (input: Booking) => input.experience === experience && (type!==groupType || input.guests<=GROUP_MAX_GUESTS) && (!trial || (
    (input.bookingId === giftCalendarTrial.id || input.bookingId === giftCalendarTrial.ordinaryId) && input.guests === 2 && isGiftCalendarTrialSlot(input.slot)
    && (!input.previous || isGiftCalendarTrialSlot(input.previous))
  ));
  async function at(slot: Slot) {
    const [year, month] = slot.day.split("-").map(Number);
    const bounds = calendarMonthBounds(year, month);
    const found = (await events.list(bounds.timeMin, bounds.timeMax)).filter(event => {
      const value = asSlot(event);
      return value && value.success && same(slot, value.data)
        && (trial || (permittedEvent(event) && classifyEventType(event) === type));
    });
    return found.length === 1 && permittedEvent(found[0]) ? found[0] : null;
  }
  async function inspect(input: Booking) {
    if (!allowed(input)) return { state: "unknown" } as const;
    const next = await at(input.slot);
    if (!next || !isBooked(next, input)) return { state: "unknown" } as const;
    await settleShared(next, input, "confirmed");
    if (input.previous && !same(input.previous, input.slot)) {
      const old = await at(input.previous);
      if (!old) return { state: "unknown" } as const;
      if (own(old, input.bookingId)) {
        if (!isBooked(old, input) || !old.id || !old.etag || !old.extendedProperties?.private?.[priorTitle]) return { state: "unknown" } as const;
        return { state: "release_required", old } as const;
      }
      await settleShared(old, input, "released");
    }
    return { state: "confirmed" } as const;
  }
  const observe = async (input: Booking) => (await inspect(input)).state;
  async function release(input: Booking): Promise<"confirmed" | "release_required" | "unknown"> {
    const state = await inspect(input);
    if (state.state !== "release_required") return state.state;
    const { old } = state;
    const properties = old.extendedProperties!.private!;
    const typeKey = Object.keys(slotTypeProperties(type))[0];
    // Google's PATCH uses literal JSON null to clear a property. Use the old
    // slot ETag from the same inspection that verified both reservations.
    const privateUpdate = { [markerKey]: null, [guestKey]: null, [priorTitle]: null, [priorType]: null,
      [typeKey]: properties[priorType] || null } as unknown as Record<string, string>;
    try {
      await events.patch(old.id!, old.etag!, { summary: properties[priorTitle], extendedProperties: { private: privateUpdate } });
      return await observe(input);
    } catch { return "unknown"; }
  }
  return {
    available() {
      return trial
        ? availableSlots(events.list, now(), event => {
          const slot = asSlot(event);
          return Boolean(slot && slot.success && isGiftCalendarTrialSlot(slot.data) && isOpen(event));
        }, () => true)
        : listGiftAvailableSlots(events.list, now(),type);
    },
    observe,
    release,
    async cancel(input: Booking): Promise<"canceled" | "unknown"> {
      if (!allowed(input) || input.previous) return "unknown";
      const cancellationKey = "misocaRoastGiftCanceled";
      const canceled = (event: Event | null) => event?.extendedProperties?.private?.[cancellationKey] === input.bookingId;
      try {
        const event = await at(input.slot);
        if (!event?.id || !event.etag) return "unknown";
        if (canceled(event)) { await settleShared(event, input, "released"); return "canceled"; }
        const properties = event.extendedProperties?.private;
        if (!isBooked(event, input) || !properties?.[priorTitle]) return "unknown";
        const typeKey = Object.keys(slotTypeProperties(type))[0];
        const clear = { [markerKey]: null, [guestKey]: null, [priorTitle]: null, [priorType]: null,
          [typeKey]: properties[priorType] || null, [cancellationKey]: input.bookingId } as unknown as Record<string, string>;
        try {
          await events.patch(event.id, event.etag, { summary: properties[priorTitle], extendedProperties: { private: clear } });
        } catch { /* A write may have succeeded even if the response was lost. */ }
        const verified = await at(input.slot);
        if (verified?.id !== event.id || !canceled(verified)) return "unknown";
        await settleShared(verified, input, "released");
        return "canceled";
      } catch { return "unknown"; }
    },
    async cancelTrial(input: Booking): Promise<"canceled" | "unknown"> {
      if (!trial || !allowed(input) || input.previous) return "unknown";
      try {
        const event = await at(input.slot);
        if (!event?.id || !event.etag) return "unknown";
        if (isOpen(event)) return "canceled";
        if (!isBooked(event,input)) return "unknown";
        const clear = { [markerKey]: null, [guestKey]: null, [priorTitle]: null, [priorType]: null } as unknown as Record<string, string>;
        await events.patch(event.id,event.etag,{extendedProperties:{private:clear}});
        const verified = await at(input.slot);
        return verified?.id === event.id && isOpen(verified) ? "canceled" : "unknown";
      } catch { return "unknown"; }
    },
    async confirm(input: Booking): Promise<"confirmed" | "unavailable" | "release_required" | "unknown"> {
      if (!allowed(input)) return "unavailable";
      if (Date.parse(`${input.slot.day}T${input.slot.start}:00+09:00`) <= now()) return "unavailable";
      try {
        const next = await at(input.slot);
        const moving = input.previous && !same(input.previous, input.slot);
        const old = moving && input.previous ? await at(input.previous) : null;
        if (moving && (!old?.id || !old.etag || !isBooked(old, input) || !old.extendedProperties?.private?.[priorTitle])) return "unknown";
        if (!next || !isOpen(next)) return next && isBooked(next, input) ? observe(input) : "unavailable";
        const client = shared();
        if (experience==="group" && !client) return "unavailable";
        if (client) {
          const slot = sharedTimeSlot(next);
          if (!slot) return "unavailable";
          const overlaps = await events.list(next.start!.dateTime!, next.end!.dateTime!);
          if (hasOverlappingCalendarBooking(overlaps.filter(event => event.id !== old?.id), slot)) return "unavailable";
          const state = await client.action("acquire",claimSlot(slot),input.bookingId);
          if (state === "occupied" || state === "released") return "unavailable";
          if (state !== "held") return "unknown";
        }
        const slotProperties = slotTypeProperties(type);
        const typeKey = Object.keys(slotProperties)[0];
        try {
          await events.patch(next.id!, next.etag!, {
            summary: trial ? giftCalendarTrial.title : bookedTitle(type),
            extendedProperties: { private: {
              ...slotProperties, [markerKey]: input.bookingId, [guestKey]: String(input.guests), [priorTitle]: next.summary!,
              [priorType]: next.extendedProperties?.private?.[typeKey] ?? "",
            } },
          });
        } catch (error) {
          return error instanceof GiftCalendarConflict && !client ? "unavailable" : "unknown";
        }
        const verified = await at(input.slot);
        if (!verified || !isBooked(verified, input) || verified.id !== next.id) return "unknown";
        return old ? await release(input) : await observe(input);
      } catch {
        // A concurrent or ambiguous Calendar write can't be treated as a
        // successful reservation. Give staff a read-only reconciliation path.
        return "unknown";
      }
    },
  };
}
