import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { z } from "zod";

const binding = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("calendar"),
    eventId: z.string().regex(/^[a-zA-Z0-9_@.-]{1,160}$/),
    reservationRef: z.string().regex(/^[a-f0-9]{64}$/),
    startsAt: z.number().int().positive(),
  }).strict(),
  z.object({
    kind: z.literal("gift"),
    reservationRef: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
    startsAt: z.number().int().positive(),
  }).strict(),
]);

type PreparationReservation = z.infer<typeof binding>;
const purpose = Buffer.from("misoca-experience-preparation-v1");

function secret(key: string) {
  if (!/^[a-f0-9]{64}$/.test(key)) throw Error("PREPARATION_KEY_UNAVAILABLE");
  return createHmac("sha256", Buffer.from(key, "hex")).update(purpose).digest();
}

export function issuePreparationToken(key: string, reservation: PreparationReservation) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret(key), nonce);
  cipher.setAAD(purpose);
  const payload = Buffer.concat([cipher.update(JSON.stringify(binding.parse(reservation)), "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), payload]).toString("base64url");
}

export function readPreparationToken(key: string, token: string, now: number) {
  if (!/^[A-Za-z0-9_-]{40,512}$/.test(token)) return null;
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.toString("base64url") !== token) return null;
    const decipher = createDecipheriv("aes-256-gcm", secret(key), raw.subarray(0, 12));
    decipher.setAAD(purpose);
    decipher.setAuthTag(raw.subarray(12, 28));
    const input = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
    const reservation = binding.parse(JSON.parse(input.toString("utf8")));
    return now < reservation.startsAt ? reservation : null;
  } catch {
    return null;
  }
}

export function preparationLink(origin: string, key: string, reservation: PreparationReservation) {
  const url = new URL("/experience/preparation", origin);
  if (url.protocol !== "https:" || url.origin !== origin) throw Error("PREPARATION_ORIGIN_UNAVAILABLE");
  url.hash = new URLSearchParams({ form: issuePreparationToken(key, reservation) }).toString();
  return url.toString();
}
