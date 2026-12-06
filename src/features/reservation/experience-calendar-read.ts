import type { calendar_v3 } from "googleapis";
import { getCalendarClient, getCalendarFreeBusyClient, getCalendarId } from "./calendar-client";
import { bookingState, calendarMonthBounds, isSharedTimeStopped, reservationTitleParts } from "./calendar-slot-state";
import type { AvailabilityInterval, PublishedExperienceSlot } from "./experience-availability";

type Event = calendar_v3.Schema$Event;
const range = (event: Event): AvailabilityInterval | null => {
  const epoch = (date: Event["start"]) => Date.parse(date?.dateTime ?? (date?.date ? date.date + "T00:00:00+09:00" : ""));
  const start = epoch(event.start), end = epoch(event.end);
  return Number.isFinite(start) && end > start ? { start, end } : null;
};

/** Booking placeholders share the venue calendar with private events. Only
 * interval and booking state survive this projection. */
export function projectExperienceCalendar(events: Event[]) {
  const published: PublishedExperienceSlot[] = [];
  const occupied: AvailabilityInterval[] = [];
  const calendarBusy: AvailabilityInterval[] = [];
  for (const event of events) {
    if (event.status === "cancelled") continue;
    const interval = range(event);
    if (!interval) continue;
    const state = bookingState(event);
    const { status } = reservationTitleParts(event.summary ?? "");
    const kind = state.type === "プライベート焙煎体験" ? "private"
      : state.type === "グループ焙煎体験" ? "group" : null;
    if (kind && state.state === "open" && !event.recurringEventId) {
      published.push({ ...interval, kind });
    } else if (status === "予約済み" || status === "満席" || status === "予約中" || isSharedTimeStopped(event)) {
      occupied.push(interval);
    } else {
      calendarBusy.push(interval);
    }
  }
  return { published, occupied, calendarBusy };
}

// This is the store's shared calendar. Read intervals through Freebusy only.
const VENUE_BUSY_CALENDAR_ID = "misocacoffee@gmail.com";

async function readVenueBusy(calendarId: string, bounds: ReturnType<typeof calendarMonthBounds>): Promise<AvailabilityInterval[]> {
  if (calendarId === VENUE_BUSY_CALENDAR_ID) return [];
  try {
    const { data } = await getCalendarFreeBusyClient().freebusy.query({
      requestBody: { ...bounds, timeZone: "Asia/Tokyo", items: [{ id: VENUE_BUSY_CALENDAR_ID }] },
    }, { timeout: 1800, retry: false });
    const venue = data.calendars?.[VENUE_BUSY_CALENDAR_ID];
    if (!venue || venue.errors?.length) return [];
    return (venue.busy ?? []).flatMap((interval) => {
      const start = Date.parse(interval.start ?? "");
      const end = Date.parse(interval.end ?? "");
      return Number.isFinite(start) && end > start ? [{ start, end }] : [];
    });
  } catch {
    // The store may not yet have granted the production account access.
    return [];
  }
}

export async function readExperienceCalendar(year: number, month: number) {
  const api = getCalendarClient();
  const calendarId = getCalendarId();
  const bounds = calendarMonthBounds(year, month);
  const venueBusy = readVenueBusy(calendarId, bounds);
  const events: Event[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 5; page++) {
    const { data } = await api.events.list({
      calendarId, ...bounds, singleEvents:true, pageToken, maxResults:250,
      fields:"nextPageToken,items(status,summary,start,end,recurringEventId,extendedProperties/private,attendees/responseStatus)",
    }, { timeout:3500,retry:false });
    events.push(...data.items ?? []);
    if (!data.nextPageToken) {
      const projected = projectExperienceCalendar(events);
      projected.calendarBusy.push(...await venueBusy);
      return projected;
    }
    pageToken = data.nextPageToken;
  }
  throw Error("EXPERIENCE_CALENDAR_INCOMPLETE");
}
