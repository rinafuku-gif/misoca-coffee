import { z } from "zod";
import { experienceBookingContact } from "../reservation/experience-reminders";

export const giftLinkPath = "/shop/gift-ticket/use";
export const giftTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const giftDateSchema = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine(value => {
  const at = Date.parse(value);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value;
});
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const giftSlotSchema = z.object({ day: giftDateSchema, start: time }).strict();
export const giftPreferenceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("slot"), slot: giftSlotSchema }).strict(),
  z.object({
    kind: z.literal("preferred"),
    days: z.array(giftDateSchema).min(1).max(3).refine(days => new Set(days).size === days.length),
    times: z.array(time).min(1).max(3).optional(),
    note: z.string().trim().max(500).optional(),
    channel: z.enum(["email","line"]).optional(),
  }).strict().refine(value => !value.times || value.times.length === value.days.length),
]);
export const giftDateOfferSchema = z.object({id:z.uuid(),slot:giftSlotSchema,until:z.number().int().positive()}).strict();
export const giftRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read"), token: giftTokenSchema, dateRequests: z.literal(true).optional() }).strict(),
  z.object({ action: z.literal("accept-offer"), token:giftTokenSchema, offerId:z.uuid() }).strict(),
  z.object({ action: z.literal("change"), token: giftTokenSchema, slot: giftSlotSchema }).strict(),
  z.object({ action: z.literal("request"), token: giftTokenSchema, requestId: z.uuid(), guests: z.number().int().min(1).max(9), preference: giftPreferenceSchema, contact: experienceBookingContact, proxy: z.enum(["purchaser", "attendee"]).optional(), newsletterConsent: z.literal("v1").optional() }).strict(),
]).refine(input => input.action !== "request" || input.preference.kind !== "preferred" ||
  !input.preference.times || input.preference.days.length === 3, "Select three different dates");
export const giftTicketResponseSchema = z.object({
  code: z.string().regex(/^MC-[A-F0-9]{48}$/),
  expiresOn: giftDateSchema,
  state: z.enum(["open", "requested", "confirmed", "changing", "used", "expired", "held", "void", "canceled"]),
  message: z.string().max(300).optional(),
  slot: giftSlotSchema.optional(),
  availability: z.enum(["known", "unknown"]),
  slots: z.array(giftSlotSchema).max(30),
  dateRequests: z.literal(true).optional(),
  experience: z.literal("group").optional(),
  dateOffer: giftDateOfferSchema.optional(),
  dateRequestDeclined: z.literal(true).optional(),
  dateRequestLine: z.enum(["unlinked","linked"]).optional(),
  changeSlots: z.array(giftSlotSchema).max(30).optional(),
  canGift: z.boolean().optional(),
  purchasedGuests: z.number().int().min(1).max(9).optional(),
  preparationUrl: z.string().regex(/^\/experience\/preparation#form=[A-Za-z0-9_-]{40,512}$/).optional(),
}).strict();
