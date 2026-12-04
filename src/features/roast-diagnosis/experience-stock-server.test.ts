import { describe, expect, it, vi } from "vitest";
import { readExperienceStock } from "./experience-stock-server";
import type { Catalog, CatalogProduct } from "@/features/shop/purchase-catalog";

const product = (part: string, update: Partial<CatalogProduct>): CatalogProduct => ({
  skuId: "bn_" + part.repeat(32) + "_300", name: "在庫のある豆", unit: "300g・豆",
  unitPrice: 2000, kind: "physical", maxQuantity: 0, experienceAvailable: true, ...update,
});
const page = (items: CatalogProduct[], nextOffset: number | null = null): Catalog => ({
  items, nextOffset, acceptingOrders: false, roastBatch: null,
  deliveryMethods: undefined, reception: undefined,
});

describe("焙煎体験の在庫候補", () => {
  it("焙煎便・通販の受付停止中も在庫のある豆を全ページから選べる", async () => {
    const pages = vi.fn(async (offset: number) => offset === 0
      ? page([product("a", {}), product("b", { experienceAvailable: false }),
        product("c", { skuId: "gd_" + "c".repeat(32) + "_1" })], 50)
      : page([product("a", {}), product("d", { name: "次のページの豆" })]));
    const result = await readExperienceStock(pages, async () => []);
    expect(result.items.map(item => item.name)).toEqual(["在庫のある豆", "次のページの豆"]);
    expect(pages.mock.calls).toEqual([[0], [50]]);
    expect(JSON.stringify(result)).not.toMatch(/experienceAvailable|unitPrice|maxQuantity/);
  });

  it("在庫照会の失敗と在庫0件を区別する", async () => {
    await expect(readExperienceStock(async () => page([product("a", { experienceAvailable: false })]), async () => []))
      .resolves.toEqual({ configured: true, items: [] });
    await expect(readExperienceStock(async () => page([product("a", { experienceAvailable: undefined })]), async () => []))
      .rejects.toThrow("EXPERIENCE_STOCK_UNAVAILABLE");
    await expect(readExperienceStock(async () => page([], 0), async () => []))
      .rejects.toThrow("EXPERIENCE_STOCK_UNAVAILABLE");
  });

  it("豆の表示情報が取得できなくても、在庫が確認できた豆を候補にする", async () => {
    const result = await readExperienceStock(async () => page([product("a", {})]), async () => { throw new Error("display only"); });
    expect(result.items.map(item => item.name)).toEqual(["在庫のある豆"]);
  });
});
