import { describe, expect, it } from "vitest";
import { publicCommercePayload } from "./commerce-events";

const product = { skuId: "public-bean-300", kind: "physical" as const, unitPrice: 950 };

describe("public commerce analytics", () => {
  it("emits only public catalog fields even when the URL contains private parameters", () => {
    expect(publicCommercePayload("https://misocacoffee.com/shop?token=private#private", product)).toEqual({
      page_location: "https://misocacoffee.com/shop",
      page_referrer: "",
      page_title: "三十日珈琲",
      currency: "JPY",
      value: 950,
      items: [{ item_id: "public-bean-300", item_category: "physical", price: 950, quantity: 1 }],
    });
  });

  it.each(["/shop/order", "/shop/success", "/shop/order-cancel", "/shop/gift-ticket/line", "/shop/gift-ticket/use"])(
    "does not emit on %s",
    path => expect(publicCommercePayload("https://misocacoffee.com" + path, product)).toBeNull(),
  );
});
