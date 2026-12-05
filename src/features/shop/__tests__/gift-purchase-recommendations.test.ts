import { describe, expect, it } from "vitest";
import { giftPurchaseRecommendations } from "../gift-purchase-recommendations";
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
