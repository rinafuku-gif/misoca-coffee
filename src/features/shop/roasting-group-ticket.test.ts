import { expect, it } from "vitest";
import { groupTicketParty, groupTicketPoolId, groupTicketPrice, groupTicketSku, isGroupTicketLine, proposedGroupTicketSkus } from "./roasting-group-ticket";
import { isRoastingTicketLine, roastingTicketPrice } from "./roasting-ticket-tier";

it("prices each group participant and keeps group credentials separate from pair tickets", () => {
  const group={skuId:groupTicketSku(3),kind:"gift",price:13_200};
  expect(groupTicketPrice(1)).toBe(4_400);
  expect(groupTicketPrice(6)).toBe(26_400);
  expect(()=>groupTicketPrice(7)).toThrow("GROUP_TICKET_GUESTS_INVALID");
  expect(isGroupTicketLine(group)).toBe(true);
  expect(isGroupTicketLine({...group,price:8_800})).toBe(false);
  expect(isGroupTicketLine({...group,kind:"physical"})).toBe(false);
  expect(groupTicketParty("misoca-roast-group-ticket-03")).toBeUndefined();
  expect(isRoastingTicketLine("pair",group)).toBe(false);
  expect(roastingTicketPrice(2)).toBe(8_800);
  expect(proposedGroupTicketSkus().map(row=>[row.poolId,row.consumption,row.active])).toEqual(
    [1,2,3,4,5,6].map(party=>[groupTicketPoolId,party,false])
  );
});
