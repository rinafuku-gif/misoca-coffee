import type { calendar_v3 } from "googleapis";
import { z } from "zod";
import { bookingState, calendarMonthBounds, classifyEventType, slotTypeProperties, toDateString, toTimeString } from "./calendar-slot-state";
import { giftSlotSchema } from "../shop/gift-ticket-contract";
import { giftCalendarInput } from "./gift-calendar-contract";

type Event = calendar_v3.Schema$Event;
type Slot = z.infer<typeof giftSlotSchema>;
type Booking = Extract<z.infer<typeof giftCalendarInput>, { action: "confirm" | "observe" | "release" }>;
export interface GiftCalendarEvents {
  list(from: string, to: string): Promise<Event[]>;
  patch(id: string, etag: string, patch: Event): Promise<void>;
}
const type = "プライベート焙煎体験";
const booked = "予約済み｜焙煎体験ギフト券";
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
const open = (event: Event) => Boolean(event.id && event.etag && !marked(event) && !event.recurringEventId
  && bookingState(event).state === "open" && classifyEventType(event) === type);
const matches = (event: Event, booking: Booking) => own(event, booking.bookingId)
  && event.summary === booked && !event.recurringEventId && !event.attendees?.length && event.extendedProperties?.private?.[guestKey] === String(booking.guests);

export function createGiftCalendar(events: GiftCalendarEvents, now = Date.now) {
  async function at(slot: Slot) {
    const [year, month] = slot.day.split("-").map(Number);
    const bounds = calendarMonthBounds(year, month);
    const found = (await events.list(bounds.timeMin, bounds.timeMax)).filter(event => {
      const value = asSlot(event);
      return value && value.success && same(slot, value.data) && classifyEventType(event) === type;
    });
    return found.length === 1 ? found[0] : null;
  }
  async function inspect(input: Booking) {
    const next = await at(input.slot);
    if (!next || !matches(next, input)) return { state: "unknown" } as const;
    if (input.previous && !same(input.previous, input.slot)) {
      const old = await at(input.previous);
      if (!old) return { state: "unknown" } as const;
      if (own(old, input.bookingId)) {
        if (!matches(old, input) || !old.id || !old.etag || !old.extendedProperties?.private?.[priorTitle]) return { state: "unknown" } as const;
        return { state: "release_required", old } as const;
      }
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
    async available() {
      const local = new Date(now() + 9 * 60 * 60 * 1000);
      const from = calendarMonthBounds(local.getUTCFullYear(), local.getUTCMonth() + 1).timeMin;
      const next = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1));
      const to = calendarMonthBounds(next.getUTCFullYear(), next.getUTCMonth() + 1).timeMax;
      const slots = (await events.list(from, to)).flatMap(event => {
        if (!open(event) || Date.parse(event.start?.dateTime ?? "") <= now()) return [];
        const value = asSlot(event);
        return value && value.success ? [value.data] : [];
      });
      return slots.filter(slot => slots.filter(other => same(other, slot)).length === 1).slice(0, 30);
    },
    observe,
    release,
    async confirm(input: Booking): Promise<"confirmed" | "unavailable" | "release_required" | "unknown"> {
      if (Date.parse(`${input.slot.day}T${input.slot.start}:00+09:00`) <= now()) return "unavailable";
      try {
        const next = await at(input.slot);
        const moving = input.previous && !same(input.previous, input.slot);
        const old = moving && input.previous ? await at(input.previous) : null;
        if (moving && (!old?.id || !old.etag || !matches(old, input) || !old.extendedProperties?.private?.[priorTitle])) return "unknown";
        if (!next || !open(next)) return next && matches(next, input) ? observe(input) : "unavailable";
        const slotProperties = slotTypeProperties(type);
        const typeKey = Object.keys(slotProperties)[0];
        try {
          await events.patch(next.id!, next.etag!, {
            summary: booked,
            extendedProperties: { private: {
              ...slotProperties, [markerKey]: input.bookingId, [guestKey]: String(input.guests), [priorTitle]: next.summary!,
              [priorType]: next.extendedProperties?.private?.[typeKey] ?? "",
            } },
          });
        } catch (error) {
          return error instanceof GiftCalendarConflict ? "unavailable" : "unknown";
        }
        const verified = await at(input.slot);
        if (!verified || !matches(verified, input) || verified.id !== next.id) return "unknown";
        return old ? await release(input) : await observe(input);
      } catch {
        // A concurrent or ambiguous Calendar write can't be treated as a
        // successful reservation. Give staff a read-only reconciliation path.
        return "unknown";
      }
    },
  };
}
