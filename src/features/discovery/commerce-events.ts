import { approvedCampaignParams } from "./campaign-policy";

/** Public commerce interactions. These receive only catalog data, never checkout input. */
type PublicItem = { skuId: string; kind: "physical" | "gift"; unitPrice: number };
type EventName = "view_item" | "add_to_cart";
type Payload = {
  page_location: string;
  page_referrer: "";
  page_title: string;
  currency: "JPY";
  value: number;
  items: { item_id: string; item_category: string; price: number; quantity: number }[];
};
const publicPaths = new Set(["/shop", "/shop/gift-ticket", "/experience"]);
const sku = /^[A-Za-z0-9_-]{1,128}$/;

export function publicCommercePayload(url: string, item: PublicItem): Payload | null {
  try {
    const page = new URL(url);
    if (!["http:", "https:"].includes(page.protocol) || page.username || page.password) return null;
    if (!publicPaths.has(page.pathname) || !sku.test(item.skuId)) return null;
    if (!Number.isSafeInteger(item.unitPrice) || item.unitPrice < 0) return null;
    const campaign = approvedCampaignParams(page.searchParams).toString();
    return {
      page_location: page.origin + page.pathname + (campaign ? "?" + campaign : ""),
      page_referrer: "",
      page_title: "三十日珈琲",
      currency: "JPY",
      value: item.unitPrice,
      items: [{ item_id: item.skuId, item_category: item.kind, price: item.unitPrice, quantity: 1 }],
    };
  } catch {
    return null;
  }
}

export function reportPublicCommerce(name: EventName, item: PublicItem): boolean {
  if (process.env.NEXT_PUBLIC_JOURNEY_ANALYTICS_ENABLED !== "true") return false;
  try {
    const payload = publicCommercePayload(window.location.href, item);
    const send = (window as Window & { gtag?: (command: "event", name: EventName, payload: Payload) => void }).gtag;
    if (!payload || !send) return false;
    send("event", name, payload);
    return true;
  } catch {
    return false;
  }
}

/** Only the first accepted checkout from the public shop is measured here.
 * The private checkout and receipt paths require server-side measurement. */
export function reportPublicCheckout(): boolean {
  if (process.env.NEXT_PUBLIC_JOURNEY_ANALYTICS_ENABLED !== "true") return false;
  try {
    if (window.location.pathname !== "/shop") return false;
    const send = (window as Window & {
      gtag?: (command: "event", name: "begin_checkout", params: Record<string, string>) => void;
    }).gtag;
    if (!send) return false;
    send("event", "begin_checkout", {
      page_location: window.location.origin + "/shop",
      page_referrer: "",
      page_title: "三十日珈琲",
    });
    return true;
  } catch {
    return false;
  }
}
