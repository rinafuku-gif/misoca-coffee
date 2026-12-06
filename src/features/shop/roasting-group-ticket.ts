import { GROUP_MAX_GUESTS } from "../reservation/group-reservation-constants";

export const groupTicketUnitPrice = 4_400;
export const groupTicketPoolId = "misoca-roast-group-tickets";
export const groupTicketGuestOptions = Array.from({length:GROUP_MAX_GUESTS},(_, index)=>index+1);

const groupTicketSkuPattern = /^misoca-roast-group-ticket-([1-9])$/;
export function groupTicketSku(guests:number) {
  if (!Number.isInteger(guests) || guests<1 || guests>GROUP_MAX_GUESTS) {
    throw Error("GROUP_TICKET_GUESTS_INVALID");
  }
  return "misoca-roast-group-ticket-"+guests;
}

export function groupTicketParty(sku:string) {
  const match=groupTicketSkuPattern.exec(sku);
  if (!match) return undefined;
  const guests=Number(match[1]);
  return guests<=GROUP_MAX_GUESTS ? guests : undefined;
}

export function groupTicketPrice(guests:number) {
  groupTicketSku(guests);
  return guests*groupTicketUnitPrice;
}

export function isGroupTicketLine(line:{skuId:string;kind:string;price:number}) {
  const guests=groupTicketParty(line.skuId);
  return line.kind==="gift" && guests!==undefined && line.price===groupTicketPrice(guests);
}

/** The receipt records one credential for the whole party. Inventory counts
 * admissions against a dedicated group pool, with no writes to the pair pool. */
export function proposedGroupTicketSkus() {
  return groupTicketGuestOptions.map(guests=>({
    id:groupTicketSku(guests),poolId:groupTicketPoolId,name:`グループ焙煎体験チケット（${guests}名）`,
    unit:"1組",consumption:guests,price:groupTicketPrice(guests),kind:"gift" as const,active:false,
  }));
}
