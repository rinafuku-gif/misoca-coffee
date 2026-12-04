import { z } from "zod";
import { giftSlotSchema } from "../shop/gift-ticket-contract";

const booking = {
  bookingId: z.string().regex(/^misoca-gift-[A-Za-z0-9_-]{1,128}$/),
  slot: giftSlotSchema, guests: z.number().int().min(1).max(4), previous: giftSlotSchema.nullable(),
};
export const giftCalendarInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("available") }).strict(),
  z.object({ ...booking, action: z.literal("confirm") }).strict(),
  z.object({ ...booking, action: z.literal("observe") }).strict(),
  z.object({ ...booking, action: z.literal("release") }).strict(),
]);
export const giftCalendarPath = "/api/internal/gift-calendar";
