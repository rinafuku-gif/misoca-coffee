import { expect, it } from "vitest";
import { isRoastingTicketLine, roastingTicketGuestOptions, roastingTicketParty, roastingTicketPrice, roastingTicketSku } from "../shop/roasting-ticket-tier";

it("keeps the base price and calculates each extra person on one ticket", () => {
  expect(roastingTicketGuestOptions.map(roastingTicketPrice)).toEqual([8800,8800,13200,17600,22000,26400,30800,35200,39600]);
  expect(roastingTicketParty("gift","gift")).toBe(2);
  expect(roastingTicketParty("gift",roastingTicketSku("gift",9))).toBe(9);
  for (const forged of ["gift-party-2","gift-party-09","gift-party-10","other-party-9"]) {
    expect(roastingTicketParty("gift",forged)).toBeUndefined();
  }
  expect(isRoastingTicketLine("gift",{skuId:"gift-party-3",kind:"gift",price:8800})).toBe(false);
  expect(isRoastingTicketLine("gift",{skuId:"gift-party-3",kind:"gift",price:13200})).toBe(true);
});
