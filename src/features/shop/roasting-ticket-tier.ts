export const roastingTicketGuestOptions = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type RoastingTicketGuests = (typeof roastingTicketGuestOptions)[number];

export function isRoastingTicketGuests(value: unknown): value is RoastingTicketGuests {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 9;
}

export function roastingTicketPrice(guests: RoastingTicketGuests) {
  if (!isRoastingTicketGuests(guests)) throw Error("ROASTING_TICKET_GUESTS_INVALID");
  return 8_800 + Math.max(0, guests - 2) * 4_400;
}

export function roastingTicketSku(baseSku: string, guests: RoastingTicketGuests) {
  return guests === 2 ? baseSku : baseSku + "-party-" + guests;
}

export function roastingTicketParty(baseSku: string, sku: string): RoastingTicketGuests | undefined {
  if (sku === baseSku) return 2;
  if (!sku.startsWith(baseSku + "-party-")) return undefined;
  const value = Number(sku.slice(baseSku.length + 7));
  return isRoastingTicketGuests(value) && roastingTicketSku(baseSku, value) === sku ? value : undefined;
}

export function isRoastingTicketLine(baseSku: string, line: { skuId: string; kind: string; price: number }) {
  const guests = roastingTicketParty(baseSku,line.skuId);
  return line.kind === "gift" && guests !== undefined && line.price === roastingTicketPrice(guests);
}
