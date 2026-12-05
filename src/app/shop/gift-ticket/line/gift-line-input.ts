import { giftTokenSchema } from "@/features/shop/gift-ticket-contract";

export function readGiftLineInput(hash: string): { challenge: string } | { token: string } | null {
  const fragment = new URLSearchParams(hash.slice(1));
  const challenge = giftTokenSchema.safeParse(fragment.get("claim"));
  if (challenge.success) return { challenge: challenge.data };
  const ticket = giftTokenSchema.safeParse(fragment.get("ticket"));
  return ticket.success ? { token: ticket.data } : null;
}
