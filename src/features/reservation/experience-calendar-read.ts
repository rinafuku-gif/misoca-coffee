import type { calendar_v3 } from "googleapis";
import { getCalendarClient, getCalendarId } from "./calendar-client";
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

export async function readExperienceCalendar(year: number, month: number) {
  const api = getCalendarClient();
  const events: Event[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 5; page++) {
    const { data } = await api.events.list({
      calendarId:getCalendarId(), ...calendarMonthBounds(year,month), singleEvents:true, pageToken, maxResults:250,
      fields:"nextPageToken,items(status,summary,start,end,recurringEventId,extendedProperties/private,attendees/responseStatus)",
    }, { timeout:3500,retry:false });
    events.push(...data.items ?? []);
    if (!data.nextPageToken) return projectExperienceCalendar(events);
    pageToken = data.nextPageToken;
  }
  throw Error("EXPERIENCE_CALENDAR_INCOMPLETE");
}
