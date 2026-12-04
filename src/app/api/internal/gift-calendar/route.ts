import { timingSafeEqual } from "node:crypto";
import { createGiftCalendar, GiftCalendarConflict } from "@/features/reservation/gift-calendar";
import { giftCalendarInput } from "@/features/reservation/gift-calendar-contract";
import { getCalendarClient, getCalendarId } from "@/features/reservation/calendar-client";
import { readPurchaseTransportBytes } from "@/features/shop/ledger/purchase-server-transport";

export const runtime = "nodejs";
const json = (value: object, status = 200) => Response.json(value, { status, headers: {
  "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer",
} });
export async function POST(request: Request) {
  const token = process.env.MISOCA_GIFT_CALENDAR_TOKEN;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return json({ error: "GIFT_CALENDAR_UNAVAILABLE" }, 503);
  const sent = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!sent || !timingSafeEqual(Buffer.from(sent, "hex"), Buffer.from(token, "hex")) || request.headers.has("cookie") || request.headers.has("origin")) {
    return json({ error: "GIFT_CALENDAR_DENIED" }, 403);
  }
  if (new URL(request.url).search || request.headers.get("content-type") !== "application/json") return json({ error: "GIFT_CALENDAR_INVALID" }, 400);
  let input: unknown;
  try {
    const bytes = await readPurchaseTransportBytes(request.body, 2048, AbortSignal.timeout(2000));
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { return json({ error: "GIFT_CALENDAR_INVALID" }, 400); }
  const parsed = giftCalendarInput.safeParse(input);
  if (!parsed.success) return json({ error: "GIFT_CALENDAR_INVALID" }, 400);
  const command = parsed.data;
  try {
    const calendar = getCalendarClient();
    const calendarId = getCalendarId();
    const timeout = { timeout: 3500, retry: false };
    const port = createGiftCalendar({
      async list(timeMin, timeMax) {
        const result = await calendar.events.list({ calendarId, timeMin, timeMax, singleEvents: true, maxResults: 250, orderBy: "startTime" }, timeout);
        if (result.data.nextPageToken) throw new Error("GIFT_CALENDAR_INCOMPLETE");
        return result.data.items ?? [];
      },
      async patch(eventId, etag, requestBody) {
        try {
          await calendar.events.patch({ calendarId, eventId, requestBody, sendUpdates: "none" }, { ...timeout, headers: { "If-Match": etag } });
        } catch (error) {
          if (error && typeof error === "object" && "code" in error && String(error.code) === "412") throw new GiftCalendarConflict();
          throw error;
        }
      },
    });
    if (command.action === "available") return json({ slots: await port.available() });
    if (command.action === "release") return json({ state: await port.release(command) });
    return json({ state: command.action === "confirm" ? await port.confirm(command) : await port.observe(command) });
  } catch { return json({ error: "GIFT_CALENDAR_UNAVAILABLE" }, 503); }
}
