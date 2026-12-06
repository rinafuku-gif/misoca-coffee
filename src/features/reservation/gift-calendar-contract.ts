import { z } from "zod";
import { giftSlotSchema } from "../shop/gift-ticket-contract";

const booking = {
  bookingId: z.string().regex(/^misoca-gift-[A-Za-z0-9_-]{1,128}$/),
  experience:z.literal("group").optional(),
  slot: giftSlotSchema, guests: z.number().int().min(1).max(9), previous: giftSlotSchema.nullable(),
};
export const giftCalendarInput = z.discriminatedUnion("action", [
  z.object({ action:z.literal("experience-request-times"), kind:z.enum(["private","group"]), slots:z.array(giftSlotSchema).length(3) }).strict(),
  z.object({ action:z.literal("experience-availability-admin"), month:z.string().regex(/^20\d{2}-(?:0[1-9]|1[0-2])$/) }).strict(),
  z.object({ action: z.literal("available"),experience:z.literal("group").optional() }).strict(),
  z.object({ action: z.literal("customer-history"), at: z.number().int().positive(),
    scope: z.discriminatedUnion("action", [
      z.object({action:z.literal("search"),query:z.string().trim().max(128)}).strict(),
      z.object({action:z.literal("history"),email:z.string().trim().max(254).pipe(z.email())}).strict(),
    ]), proof: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ action: z.literal("reminder-preview"), at:z.number().int().positive() }).strict(),
  z.object({ action: z.literal("prepare-trial") }).strict(),
  z.object({ action: z.literal("cleanup-trial") }).strict(),
  z.object({ ...booking, action: z.literal("confirm") }).strict(),
  z.object({ ...booking, action: z.literal("observe") }).strict(),
  z.object({ ...booking, action: z.literal("release") }).strict(),
  z.object({ ...booking, action: z.literal("cancel") }).strict(),
  z.object({ ...booking, action: z.literal("cancel-trial") }).strict(),
  z.object({ action: z.literal("confirm-ordinary-trial"), slot: giftSlotSchema }).strict(),
]);
export const giftCalendarPath = "/api/internal/gift-calendar";
