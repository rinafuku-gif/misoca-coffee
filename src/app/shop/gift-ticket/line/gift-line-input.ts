import { giftTokenSchema } from "@/features/shop/gift-ticket-contract";

export function readGiftLineInput(hash: string): { challenge: string } | { token: string } | { reservation: string } | null {
  const fragment = new URLSearchParams(hash.slice(1));
  const reservation = fragment.get("reservation");
  if (reservation && /^[A-Za-z0-9_-]{1,1200}\.[a-f0-9]{64}$/.test(reservation) && !fragment.has("claim") && !fragment.has("ticket")) return {reservation};
  const challenge = giftTokenSchema.safeParse(fragment.get("claim"));
  if (challenge.success) return { challenge: challenge.data };
  const ticket = giftTokenSchema.safeParse(fragment.get("ticket"));
  return ticket.success ? { token: ticket.data } : null;
}
