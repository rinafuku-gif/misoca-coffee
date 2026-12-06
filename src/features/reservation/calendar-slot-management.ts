import { sharedTimeClient } from "./shared-time-client";
import { createHash } from "node:crypto";
import type { calendar_v3 } from "googleapis";
import { calendarBookingPayments, calendarBookings } from "./calendar-bookings";
import { getStripe } from "@/shared/payments/stripe";
import { experienceCancellationRate, experienceRefund } from "./cancellation-policy";
import { getCalendarClient, getCalendarId } from "./calendar-client";
import {
  bookingState, calendarMonthBounds, calendarTitles, checkoutStopTime,
  reservationTitleParts, slotTypeProperties, stopProperty, toDateString, toTimeString,
} from "./calendar-slot-state";
import { adminSlotSchema, type AdminSlot, type CreateSlot } from "./slot-management-contract";

export class SlotManagementError extends Error {
  constructor(readonly status: 400 | 404 | 409) { super("RESERVATION_SLOT_REJECTED"); }
}

function responseStatus(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : null;
}

function toAdminSlot(event: calendar_v3.Schema$Event, now: number): AdminSlot | null {
  if (!event.id || !event.start?.dateTime || !event.end?.dateTime || event.status === "cancelled") return null;
  const booking = bookingState(event);
  if (!booking.type && !reservationTitleParts(event.summary ?? "").status) return null;
  const stopped = checkoutStopTime(event) !== null;
  const slot = adminSlotSchema.safeParse({
    id: event.id,
    day: toDateString(event.start.dateTime),
    start: toTimeString(event.start.dateTime),
    end: toTimeString(event.end.dateTime),
    type: booking.type,
    status: stopped && booking.state === "booked" && booking.available ? "stopped" : booking.state,
    remaining: booking.remaining,
    stopVersion: booking.state === "open" && Date.parse(event.start.dateTime) > now
      && !event.recurringEventId && !event.recurrence?.length ? event.etag ?? null : null,
  });
  return slot.success ? slot.data : null;
}

export async function listAdminSlots(month: string, now = Date.now()) {
  const [year, number] = month.split("-").map(Number);
  const calendar = getCalendarClient(), calendarId = getCalendarId();
  const slots: AdminSlot[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 20; page++) {
    const { data } = await calendar.events.list({
      calendarId, ...calendarMonthBounds(year, number), singleEvents: true, orderBy: "startTime",
      maxResults: 250, pageToken,
    });
    for (const event of data.items ?? []) {
      const slot = toAdminSlot(event, now);
      if (slot?.day.startsWith(month + "-")) slots.push(slot);
    }
    if (!data.nextPageToken) return slots;
    pageToken = data.nextPageToken;
  }
  throw new Error("CALENDAR_LIST_INCOMPLETE");
}

export async function createAdminSlot(slot: CreateSlot, now = Date.now()) {
  const start = slot.day + "T" + slot.start + ":00+09:00";
  const end = slot.day + "T" + slot.end + ":00+09:00";
  if (Date.parse(start) <= now) throw new SlotManagementError(400);
  const calendar = getCalendarClient(), calendarId = getCalendarId();
  // The same published slot cannot be inserted twice, including after a
  // timeout. Google Calendar's custom event IDs accept lowercase hex.
  const eventId = "a" + createHash("sha256").update(JSON.stringify([slot.day, slot.start, slot.end, slot.type])).digest("hex");
  const summary = calendarTitles[slot.type];
  const { data: overlaps } = await calendar.events.list({
    calendarId, timeMin: start, timeMax: end, singleEvents: true, maxResults: 250,
  });
  if (overlaps.nextPageToken) throw new SlotManagementError(409);
  for (const other of overlaps.items ?? []) {
    const row = toAdminSlot(other, now);
    if (!row || row.status === "stopped" || other.id === eventId) continue;
    if (Date.parse(other.start!.dateTime!) < Date.parse(end) && Date.parse(other.end!.dateTime!) > Date.parse(start)) {
      const complementary = row.status === "open" && row.day === slot.day && row.start === slot.start && row.end === slot.end
        && ((slot.type === "グループ焙煎体験" && row.type === "プライベート焙煎体験")
          || (slot.type === "プライベート焙煎体験" && row.type === "グループ焙煎体験"));
      const shared = complementary ? sharedTimeClient() : null;
      if (!shared) throw new SlotManagementError(409);
      const minute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
      if (await shared.blocked({ eventId, day: slot.day, start: minute(slot.start), end: minute(slot.end),
        kind: slot.type === "グループ焙煎体験" ? "group" : "private" })) throw new SlotManagementError(409);
    }
  }

  let event: calendar_v3.Schema$Event;
  try {
    ({ data: event } = await calendar.events.insert({
      calendarId, sendUpdates: "none",
      requestBody: {
        id: eventId, summary,
        start: { dateTime: start, timeZone: "Asia/Tokyo" },
        end: { dateTime: end, timeZone: "Asia/Tokyo" },
        extendedProperties: { private: slotTypeProperties(slot.type) },
      },
    }));
  } catch (error) {
    if (responseStatus(error) !== 409) throw error;
    ({ data: event } = await calendar.events.get({ calendarId, eventId }));
    const stored = toAdminSlot(event, now);
    if (stored?.type !== slot.type || stored.day !== slot.day || stored.start !== slot.start
        || stored.end !== slot.end || stored.status !== "open") throw new SlotManagementError(409);
  }
  const result = toAdminSlot(event, now);
  if (!result || result.status !== "open") throw new Error("CALENDAR_WRITE_UNCONFIRMED");
  return result;
}

export async function stopAdminSlot(id: string, version: string, now = Date.now()) {
  const calendar = getCalendarClient(), calendarId = getCalendarId();
  let event: calendar_v3.Schema$Event;
  try {
    ({ data: event } = await calendar.events.get({ calendarId, eventId: id }));
  } catch (error) {
    if (responseStatus(error) === 404 || responseStatus(error) === 410) throw new SlotManagementError(404);
    throw error;
  }
  const before = toAdminSlot(event, now);
  if (before?.status === "stopped") return before;
  if (!before?.stopVersion || before.stopVersion !== version) throw new SlotManagementError(409);
  try {
    ({ data: event } = await calendar.events.patch({
      calendarId, eventId: id, sendUpdates: "none",
      requestBody: {
        extendedProperties: { private: { ...event.extendedProperties?.private, [stopProperty]: String(now) } },
      },
    }, { headers: { "If-Match": version } }));
  } catch (error) {
    if (responseStatus(error) === 412) throw new SlotManagementError(409);
    throw error;
  }
  const result = toAdminSlot(event, now);
  if (!result || result.status !== "stopped") throw new Error("CALENDAR_WRITE_UNCONFIRMED");
  return result;
}

/** Read only the selected slot on the existing private calendar. */
export async function listAdminSlotBookings(id: string, includeCancellation = false) {
  try {
    const { data: event } = await getCalendarClient().events.get({ calendarId: getCalendarId(), eventId: id });
    if (event.id !== id) throw new SlotManagementError(404);
    const bookings = calendarBookings(event);
    if (!includeCancellation) return bookings;
    const start = event.start?.dateTime;
    const type = bookingState(event).type;
    if (!start || (type !== "プライベート焙煎体験" && type !== "グループ焙煎体験")) return bookings;
    const day = toDateString(start);
    const at = Date.now();
    const rate = experienceCancellationRate(day, at);
    const payments = calendarBookingPayments(event);
    return Promise.all(bookings.map(async booking => {
      const intent = payments.get(booking.ref);
      let refundYen: number | null = rate === 100 ? 0 : null;
      if (refundYen === null && intent) {
        try {
          const payment = await getStripe().paymentIntents.retrieve(intent, {expand:["latest_charge"]});
          const charge = payment.latest_charge;
          if (payment.currency === "jpy" && payment.status === "succeeded" && charge && typeof charge !== "string") {
            refundYen = Math.max(0, experienceRefund(day, at, payment.amount_received).refundYen - charge.amount_refunded);
          }
        } catch { /* Keep the reservation available while the payment amount is unconfirmed. */ }
      }
      return {...booking,cancellationQuote:{rate,refundYen}};
    }));
  } catch (error) {
    if (responseStatus(error) === 404 || responseStatus(error) === 410) throw new SlotManagementError(404);
    throw error;
  }
}
