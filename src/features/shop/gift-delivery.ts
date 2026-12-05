import { z } from "zod";

const recipient = z.string().trim().min(1).max(40).refine(text => !/[\u0000-\u001f\u007f\u2028\u2029]/.test(text));
const message = z.string().trim().min(1).max(300).refine(text => !/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/.test(text));
const address = z.string().trim().max(254).refine(value => z.email().safeParse(value).success && /^[\x21-\x7e]+$/.test(value) && !/[<>(),;:[\]"\\]/.test(value));
const details = { recipientName: recipient.optional(), message: message.optional() };
export const giftDeliverySchema = z.discriminatedUnion("destination", [
  z.object({ ...details, destination: z.literal("buyer") }).strict(),
  z.object({ ...details, destination: z.literal("purchaser-link") }).strict(),
  z.object({ ...details, destination: z.literal("recipient"), recipientEmail: address }).strict(),
]);
export type GiftDelivery = z.infer<typeof giftDeliverySchema>;

export type GiftDeliveryDraft = { destination: GiftDelivery["destination"]; email: string; confirmEmail: string; name: string; message: string };
// The rollback disables new transfer-enabled purchases while keeping support
// for links and tickets already issued by the compatible management Worker.
export const purchaserGiftHandoffEnabled = process.env.NEXT_PUBLIC_MISOCA_PURCHASER_GIFT_MODE !== "buyer-only";
export const emptyGiftDelivery: GiftDeliveryDraft = {
  destination: purchaserGiftHandoffEnabled ? "purchaser-link" : "buyer",
  email: "", confirmEmail: "", name: "", message: "",
};

export function giftDeliveryWire(draft: GiftDeliveryDraft) {
  const email = draft.email.trim();
  if (draft.destination === "recipient" && email !== draft.confirmEmail.trim()) return null;
  const result = giftDeliverySchema.safeParse({
    destination: draft.destination,
    ...(draft.destination === "recipient" ? { recipientEmail: email } : {}),
    ...(draft.name.trim() ? { recipientName: draft.name.trim() } : {}),
    ...(draft.message.trim() ? { message: draft.message.trim().replace(/\r\n?/g, "\n") } : {}),
  });
  return result.success ? result.data : null;
}
