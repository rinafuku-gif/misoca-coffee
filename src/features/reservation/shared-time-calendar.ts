import type { calendar_v3 } from "googleapis";
import { bookingState, classifyEventType, sharedTimeStopProperty, toDateString, toTimeString } from "./calendar-slot-state";

export { sharedTimeStopProperty } from "./calendar-slot-state";
type Event = calendar_v3.Schema$Event;

export function sharedTimeSlot(event: Event) {
  const type = classifyEventType(event);
  const from = event.start?.dateTime;
  const to = event.end?.dateTime;
  if (!event.id || !from || !to || event.recurringEventId || event.status === "cancelled"
      || event.extendedProperties?.private?.misocaGiftCalendarTrial
      || (type !== "プライベート焙煎体験" && type !== "グループ焙煎体験")) return null;
  const startAt = Date.parse(from);
  const endAt = Date.parse(to);
  if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || startAt >= endAt
      || startAt % 60_000 || endAt % 60_000) return null;
  const day = toDateString(from);
  const minute = (value: string) => {
    const [hour, minutes] = toTimeString(value).split(":").map(Number);
    return hour * 60 + minutes;
  };
  const sameDay = day === toDateString(to);
  if (!sameDay && (minute(to) !== 0 || day !== toDateString(new Date(endAt - 1).toISOString()))) return null;
  return { eventId: event.id, day, start: minute(from), end: sameDay ? minute(to) : 1440,
    kind: type === "グループ焙煎体験" ? "group" as const : "private" as const };
}

export async function reconcileSharedTimeCalendar(
  events: readonly Event[],
  changed: NonNullable<ReturnType<typeof sharedTimeSlot>>,
  blocked: (slot: NonNullable<ReturnType<typeof sharedTimeSlot>>) => Promise<boolean>,
  patch: (eventId: string, etag: string, body: Event) => Promise<void>,
) {
  for (const event of events) {
    const slot = sharedTimeSlot(event);
    if (!slot || slot.kind === changed.kind || slot.day !== changed.day
        || slot.start >= changed.end || changed.start >= slot.end) continue;
    const properties = event.extendedProperties?.private ?? {};
    const stopped = await blocked(slot);
    if ((properties[sharedTimeStopProperty] === "1") === stopped) continue;
    if (!event.etag) throw Error("SHARED_TIME_CALENDAR_ETAG_REQUIRED");
    await patch(slot.eventId, event.etag, {
      extendedProperties: { private: { ...properties, [sharedTimeStopProperty]: stopped ? "1" : "0" } },
    });
  }
}


export function hasOverlappingCalendarBooking(events: readonly Event[], changed: NonNullable<ReturnType<typeof sharedTimeSlot>>) {
  return events.some(event => {
    const slot = sharedTimeSlot(event);
    if (!slot || slot.eventId === changed.eventId || slot.day !== changed.day
        || slot.start >= changed.end || changed.start >= slot.end) return false;
    const { state } = bookingState(event);
    return state === "booked" || state === "full"
      || Boolean(event.extendedProperties?.private?.misocaRoastGiftBooking);
  });
}
