import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SHOP_PAUSED } from "../policy";
import { shippingFeeNotation, tshirtShippingFeeNotation } from "../receiving-method";

describe("confirmed shipping window without reopening checkout", () => {
  it.each(["src/features/shop/components/PurchaseTerms.tsx", "src/app/tokushoho/page.tsx", "src/features/shop/components/ShopCatalog.tsx", "content/pages/faq.json"])("uses seven days for shipping in %s", path => {
    const source = readFileSync(resolve(path), "utf8");
    expect(source).toContain("7日以内に発送");
    expect(source).not.toContain("3日以内に発送");
  });
  it("describes the combined free shipping threshold and the separate shirt rate", () => {
    expect(SHOP_PAUSED).toBe(false);
    const source = readFileSync(resolve("src/app/tokushoho/page.tsx"), "utf8");
    expect(source).toContain('["コーヒーの送料",');
    expect(source).toContain('["Tシャツの送料", tshirtShippingNotice]');
    expect(shippingFeeNotation).toBe("全国一律 ¥370（Tシャツを含む商品小計 ¥5,000以上で送料無料）");
    expect(tshirtShippingFeeNotation).toBe("全国一律 1枚につき ¥370");
  });
});
