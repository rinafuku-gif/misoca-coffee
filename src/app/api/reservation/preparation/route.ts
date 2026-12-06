import { previousSiteOrigin, siteOrigin } from "@/shared/site-origin";
import { z } from "zod";
import { getCalendarClient, getCalendarId } from "@/features/reservation/calendar-client";
import { currentPreparationContact } from "@/features/reservation/calendar-bookings";
import { prepareExperienceAnswers } from "@/features/reservation/experience-preparation";
import { readPreparationToken } from "@/features/reservation/experience-preparation-link";
import { readPurchaseTransportBytes } from "@/features/shop/ledger/purchase-server-transport";

export const runtime = "nodejs";

const input = z.object({ token: z.string().max(512), answers: z.unknown(), newsletter: z.uuid().optional() }).strict();
const reply = (status: number, data: object = {}) => Response.json(data, { status, headers: {
  "cache-control": "private, no-store",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
}});

export async function POST(request: Request) {
  const configuredOrigin = process.env.MISOCA_PURCHASE_SITE_ORIGIN;
  const requestOrigin = new URL(request.url).origin;
  const productionOrigins = [siteOrigin, previousSiteOrigin];
  const origin = configuredOrigin && productionOrigins.includes(configuredOrigin) && productionOrigins.includes(requestOrigin)
    ? requestOrigin : configuredOrigin;
  const backend = process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
  const key = process.env.MISOCA_PURCHASE_SERVER_KEY;
  if (!origin || !backend || !key) return reply(503);
  if (request.headers.get("origin") !== origin || requestOrigin !== origin
      || request.headers.get("sec-fetch-site") === "cross-site") return reply(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply(415);
  let raw: unknown;
  try {
    const bytes = await readPurchaseTransportBytes(request.body, 4096, AbortSignal.timeout(2000));
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { return reply(400); }
  const parsed = input.safeParse(raw);
  if (!parsed.success) return reply(400);
  const reservation = readPreparationToken(key, parsed.data.token, Date.now());
  if (!reservation) return reply(404);
  const answers = prepareExperienceAnswers(parsed.data.answers);
  if (!answers) return reply(400);
  try {
    let email: string | undefined;
    if (reservation.kind === "calendar") {
      const { data } = await getCalendarClient().events.get({
        calendarId: getCalendarId(), eventId: reservation.eventId,
      }, { timeout: 3500, retry: false });
      const contact = currentPreparationContact(data, reservation.reservationRef, reservation.startsAt);
      if (!contact) return reply(404);
      email = contact.email;
    }
    const endpoint = new URL("/api/internal/experience-preparation", backend);
    if (endpoint.protocol !== "https:" || endpoint.origin !== backend) return reply(503);
    const { kind, reservationRef, startsAt } = reservation;
    const saved = await fetch(endpoint, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ kind, reservationRef, startsAt, answers,
        ...(parsed.data.newsletter ? {consent:{reference:parsed.data.newsletter,...(email ? {email} : {})}} : {}) }),
    });
    if (saved.status === 404) return reply(404);
    if (saved.status !== 204) return reply(503);
    const unsubscribe = saved.headers.get("misoca-unsubscribe-link");
    const unsubscribePath = unsubscribe?.startsWith(siteOrigin+"/newsletter/unsubscribe#token=")
      ? unsubscribe.slice(siteOrigin.length) : undefined;
    return reply(200, { diagnosis: answers.diagnosis, unsubscribePath });
  } catch { return reply(503); }
}
