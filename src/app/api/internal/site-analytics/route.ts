import { analyticsGroups } from "@/features/discovery/site-analytics-dimensions";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getCalendarClient, getCalendarId } from "@/features/reservation/calendar-client";
import { directCalendarAttendance } from "@/features/reservation/calendar-bookings";
import { z } from "zod";
import { exchangeSiteAnalyticsAccess } from "@/features/discovery/google-analytics-federation";
import { createSiteAnalyticsReader } from "@/features/discovery/site-analytics-reader";
import { readPurchaseTransportBytes } from "@/features/shop/ledger/purchase-server-transport";

export const runtime = "nodejs";

const requestSchema = z.object({
  at: z.number().int().positive(),
  from: z.iso.date(),
  to: z.iso.date(),
  group: z.enum(analyticsGroups),
  includeAttendance: z.literal(true).optional(),
  proof: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const json = (data: object, status = 200) => Response.json(data, { status, headers: {
  "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer",
}});

export async function POST(request: Request) {
  const key = process.env.MISOCA_PURCHASE_SERVER_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key) || process.env.VERCEL_ENV !== "production") {
    return json({ state: "disconnected" }, 503);
  }
  if (request.headers.has("cookie") || request.headers.has("origin")) return json({ error: "DENIED" }, 403);
  if (request.headers.get("content-type") !== "application/json" || new URL(request.url).search) {
    return json({ error: "INVALID_REQUEST" }, 400);
  }
  let raw: unknown;
  try {
    const bytes = await readPurchaseTransportBytes(request.body, 1024, AbortSignal.timeout(2000));
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { return json({ error: "INVALID_REQUEST" }, 400); }
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "INVALID_REQUEST" }, 400);
  const { from, to, group, at, proof, includeAttendance } = parsed.data;
  const signed = createHmac("sha256", key).update(JSON.stringify([includeAttendance ? "misoca:site-analytics:v2" : "misoca:site-analytics:v1", at, from, to, group])).digest();
  const now = Date.now();
  if (at < now - 30_000 || at > now + 5000 || !timingSafeEqual(signed, Buffer.from(proof, "hex"))) {
    return json({ error: "DENIED" }, 403);
  }
  const fromAt = Date.parse(from), toAt = Date.parse(to);
  if (toAt < fromAt || toAt - fromAt > 92 * 86_400_000 || toAt > now + 86_400_000) {
    return json({ error: "INVALID_REQUEST" }, 400);
  }
  if (!includeAttendance || group !== "overview") {
    const ga = await readReport(request, from, to, group);
    return json(ga, ga.state === "connected" ? 200 : 503);
  }
  const [attendance, ga] = await Promise.all([
    group === "overview" ? readDirectAttendance(from, to, now, key).catch(() => null) : null,
    readReport(request, from, to, group),
  ]);
  return json({ ...ga, attendance }, ga.state === "connected" || attendance !== null ? 200 : 503);
}

async function readDirectAttendance(from: string, to: string, now: number, key: string) {
  const start = Date.parse(from + "T00:00:00+09:00");
  const end = Math.min(now, Date.parse(to + "T00:00:00+09:00") + 86_400_000);
  if (end <= start) return [];
  const calendar = getCalendarClient();
  const rows = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 8; page++) {
    const { data } = await calendar.events.list({
      calendarId: getCalendarId(), singleEvents: true, maxResults: 250, pageToken,
      timeMin: new Date(start).toISOString(), timeMax: new Date(end).toISOString(),
    }, { timeout: 3500, retry: false });
    for (const { email, attendedAt } of directCalendarAttendance(data.items ?? [], start, end)) {
      const match = createHmac("sha256", key).update("misoca:attendee:v1\0" + email).digest("hex");
      rows.push({ match, attendedAt });
    }
    if (rows.length > 10000) return null;
    pageToken = data.nextPageToken ?? undefined;
    if (!pageToken) return rows;
  }
  return null;
}

async function readReport(request: Request, from: string, to: string, group: typeof analyticsGroups[number]) {
  const oidc = request.headers.get("x-vercel-oidc-token");
  if (!oidc) return { state: "disconnected" };
  try {
    const read = createSiteAnalyticsReader(() => exchangeSiteAnalyticsAccess(oidc));
    const values = await read({ startDate: from, endDate: to }, group);
    return { state: "connected", ...values };
  } catch { return { state: "disconnected" }; }
}
