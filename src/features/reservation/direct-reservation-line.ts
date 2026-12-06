import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { calendar_v3 } from "googleapis";
import { bookingRefSchema, bookingSlotIdSchema } from "./booking-share-contract";
import { calendarBookings, directCalendarLineProfile, directLineProperty, directReservationRef } from "./calendar-bookings";

const challengeData = z.object({ eventId:bookingSlotIdSchema, ref:bookingRefSchema,
  expires:z.number().int().positive(), nonce:z.string().regex(/^[a-f0-9]{32}$/) }).strict();
const profileSchema = z.object({subject:z.string().regex(/^U[a-f0-9]{32}$/i),
  displayName:z.string().trim().min(1).max(120).refine(name => !/[\r\n]/.test(name))}).strict();
type Profile = z.infer<typeof profileSchema>;
const keyPattern = /^[a-f0-9]{64}$/;

export function createDirectReservationLine(ports:{
  key:string;
  now():number;
  event(eventId:string):Promise<calendar_v3.Schema$Event>;
  write(eventId:string, etag:string, fields:Record<string,string>):Promise<void>;
  verify(idToken:string, accessToken:string):Promise<Profile|null>;
}) {
  if (!keyPattern.test(ports.key)) throw Error("RESERVATION_LINE_CONFIGURATION");
  const sign = (message:string) => createHmac("sha256",Buffer.from(ports.key,"hex"))
    .update("direct-reservation-line:v1\0").update(message).digest("hex");
  async function read(eventId:string,ref:string) {
    const event = await ports.event(eventId);
    return event.id === eventId && calendarBookings(event).some(person=>person.ref===ref) ? event : null;
  }
  return {
    async issue(eventId:string,cancellationToken:string) {
      if (!bookingSlotIdSchema.safeParse(eventId).success || !z.uuid().safeParse(cancellationToken).success) return null;
      const ref = directReservationRef(eventId,cancellationToken);
      if (!await read(eventId,ref)) return null;
      const data = { eventId,ref,expires:ports.now()+5*60_000,nonce:randomBytes(16).toString("hex") };
      const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
      return payload+"."+sign(payload);
    },
    async claim(challenge:string,idToken:string,accessToken:string) {
      const match = /^([A-Za-z0-9_-]{1,1200})\.([a-f0-9]{64})$/.exec(challenge);
      if (!match || !timingSafeEqual(Buffer.from(match[2],"hex"),Buffer.from(sign(match[1]),"hex"))) return false;
      let data: z.infer<typeof challengeData>;
      try { data = challengeData.parse(JSON.parse(Buffer.from(match[1],"base64url").toString())); }
      catch { return false; }
      if (data.expires <= ports.now()) return false;
      const identity = profileSchema.safeParse(await ports.verify(idToken,accessToken));
      if (!identity.success) return false;
      const event = await read(data.eventId,data.ref);
      if (!event?.etag || data.expires <= ports.now()) return false;
      const existing = directCalendarLineProfile(event,data.ref);
      if (existing) return existing.subject === identity.data.subject;
      await ports.write(data.eventId,event.etag,{...event.extendedProperties?.private,
        [directLineProperty(data.ref)]:JSON.stringify({...identity.data, startsAt:Date.parse(event.start?.dateTime ?? ""), confirmedAt:Date.parse(event.updated ?? "")})});
      return true;
    },
  };
}

export async function verifyDirectReservationLine(idToken: string, accessToken: string, request: typeof fetch = fetch) {
  if (idToken.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(idToken) ||
      !/^[A-Za-z0-9_.~+/=-]{16,4096}$/.test(accessToken)) return null;
  const channelId = "2013008894";
  const options = { signal: AbortSignal.timeout(4000), redirect: "error", cache: "no-store" } as const;
  async function read(path: string, init: RequestInit) {
    const response = await request("https://api.line.me" + path, { ...options, ...init });
    return response.ok ? await response.json() : null;
  }
  try {
    const verified = z.object({
      iss: z.literal("https://access.line.me"), aud: z.literal(channelId),
      exp: z.number().int(), sub: profileSchema.shape.subject,
      name: profileSchema.shape.displayName,
    }).safeParse(await read("/oauth2/v2.1/verify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
    }));
    if (!verified.success || verified.data.exp <= Math.floor(Date.now() / 1000)) return null;
    const headers = { Authorization: "Bearer " + accessToken };
    const [profile, friend] = await Promise.all([read("/v2/profile", { headers }), read("/friendship/v1/status", { headers })]);
    if (profile?.userId !== verified.data.sub || friend?.friendFlag !== true) return null;
    return { subject: verified.data.sub, displayName: verified.data.name };
  } catch { return null; }
}
