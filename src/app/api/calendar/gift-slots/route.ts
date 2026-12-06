import { getCalendarClient, getCalendarId } from "@/features/reservation/calendar-client";
import { listGiftAvailableSlots } from "@/features/reservation/gift-calendar";

export const runtime = "nodejs";

export async function GET(request?: Request) {
  const experience = request ? new URL(request.url).searchParams.get("experience") : null;
  if (experience !== null && experience !== "group") {
    return Response.json({ error: "INVALID_EXPERIENCE" }, { status: 400 });
  }
  try {
    const calendar = getCalendarClient();
    const calendarId = getCalendarId();
    const slots = await listGiftAvailableSlots(async (timeMin, timeMax) => {
      const result = await calendar.events.list({
        calendarId, timeMin, timeMax, singleEvents: true, maxResults: 250, orderBy: "startTime",
      }, { timeout: 3500, retry: false });
      if (result.data.nextPageToken) throw new Error("GIFT_CALENDAR_INCOMPLETE");
      return result.data.items ?? [];
    }, Date.now(), experience === "group" ? "グループ焙煎体験" : "プライベート焙煎体験");
    return Response.json({ slots }, { headers: { "cache-control": "public, s-maxage=60" } });
  } catch {
    return Response.json({ error: "GIFT_CALENDAR_UNAVAILABLE" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
