import { describe, expect, it } from "vitest";
import { beanPurchaseRecommendations, giftPurchaseRecommendations } from "../gift-purchase-recommendations";
import type { Catalog } from "../purchase-catalog";

const bean = (id: string, maxQuantity: number, badge: "recommended" | "new" | null = null) => ({
  skuId: "bn_" + id.repeat(32) + "_300", name: id, kind: "physical" as const, unit: "300g",
  unitPrice: 1234, maxQuantity, merchandising: { note: "", badge },
});
const catalog = {
  nextOffset: null, acceptingOrders: true,
  items: [bean("a", 5), bean("b", 5, "new"), bean("c", 5, "recommended"), bean("d", 0, "recommended"),
    { ...bean("e", 5, "recommended"), skuId: "other-gift", kind: "gift" }],
} satisfies Catalog;

describe("recommendations after adding a gift", () => {
  it("uses live stock and price, preferring recommended beans and then the new badge", () => {
    expect(giftPurchaseRecommendations(catalog, []).map(item => [item.name, item.unitPrice]))
      .toEqual([["c", 1234], ["b", 1234], ["a", 1234]]);
  });
  it("returns no recommendations when orders are stopped", () => {
    expect(giftPurchaseRecommendations({ ...catalog, acceptingOrders: false }, [])).toEqual([]);
  });
});

describe("recommendations after adding beans", () => {
  const gift = { kind: "gift" as const, skuId: "roasting-gift", name: "焙煎体験", unit: "1組", unitPrice: 8800, maxQuantity: 1 };
  const withGift = { ...catalog, roastingGiftSku: gift.skuId, items: [...catalog.items, gift] };
  it("excludes the current bean and shows two available beans plus the gift at its catalog price", () => {
    expect(beanPurchaseRecommendations(withGift, [], bean("c", 5).skuId).map(item => [item.name, item.unitPrice]))
      .toEqual([["b", 1234], ["a", 1234], ["焙煎体験", 8800]]);
  });
  it("omits an unavailable gift and hides all recommendations while sales are paused", () => {
    expect(beanPurchaseRecommendations({ ...withGift, items: [...catalog.items, { ...gift, maxQuantity: 0 }] }, [], bean("c", 5).skuId)
      .map(item => item.name)).toEqual(["b", "a"]);
    expect(beanPurchaseRecommendations({ ...withGift, acceptingOrders: false }, [], bean("c", 5).skuId)).toEqual([]);
  });
});
