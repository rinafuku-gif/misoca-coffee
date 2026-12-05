import { describe, expect, it } from "vitest";
import { checkoutFormWire, emptyCheckoutForm, validateCheckoutForm } from "../checkout-form";
import { emptyGiftDelivery, giftDeliveryWire } from "../gift-delivery";
import { giftRequestSchema, giftTicketResponseSchema } from "../gift-ticket-contract";
import { catalogSchema, roastingGiftProduct } from "../purchase-catalog";
import { dropUnmeasured } from "@/shared/ui/SiteMeasurement";

const form = { ...emptyCheckoutForm, buyerName: "購入者", buyerEmail: "order@example.invalid", buyerPhone: "090-0000-0000" };
const item = { skuId: "ticket-test", kind: "gift", name: "焙煎体験ギフト", unit: "枚", unitPrice: 8800, maxQuantity: 3 };
const catalog = { nextOffset: null, acceptingOrders: true, items: [item] };

describe("焙煎体験ギフトの購入入口", () => {
  it("管理側が指定する、購入可能な券だけをカートの入口に出す", () => {
    const offered = { ...catalog, roastingGiftSku: item.skuId };
    expect(roastingGiftProduct(catalogSchema.parse(offered))?.skuId).toBe(item.skuId);
    for (const value of [catalog, { ...offered, acceptingOrders: false }, { ...offered, items: [{ ...item, maxQuantity: 0 }] },
      { ...offered, items: [{ ...item, kind: "physical" }] }, { ...offered, roastingGiftSku: "another" }]) {
      expect(roastingGiftProduct(catalogSchema.parse(value))).toBeUndefined();
    }
  });

  it("受取人のアドレスと購入者のアドレスを分け、物販があれば配送先を求める", () => {
    const direct = giftDeliveryWire({ ...emptyGiftDelivery, destination: "recipient", email: "gift@example.invalid", confirmEmail: "gift@example.invalid" });
    expect(direct).not.toBeNull();
    expect(checkoutFormWire(form, "shipping", direct!, true)).toMatchObject({ delivery: null,
      buyer: { email: "order@example.invalid" }, gift: { destination: "recipient", recipientEmail: "gift@example.invalid" } });
    expect(validateCheckoutForm(form, "shipping", true)).toEqual({});
    expect(validateCheckoutForm(form, "shipping")).toHaveProperty("postalCode");
    expect(giftDeliveryWire({ ...emptyGiftDelivery, destination: "recipient", email: "gift@example.invalid", confirmEmail: "wrong@example.invalid" })).toBeNull();
    expect(giftDeliveryWire({ ...emptyGiftDelivery, email: "ignored@example.invalid" })).toEqual({ destination: "purchaser-link" });
  });

  it("券を計測から外し、申込期限とは別の日付を受け付け、応答への顧客情報の混入を拒む", () => {
    const token = "a".repeat(64);
    expect(dropUnmeasured({ url: `https://site.invalid/shop/gift-ticket/use#ticket=${token}` })).toBeNull();
    expect(giftRequestSchema.safeParse({ action: "request", token, requestId: "122f5199-a522-4a12-8fd3-0962d39685e3", guests: 2,
      preference: { kind: "preferred", days: ["2027-07-10"] }, contact:{realName:"架空予約者",email:"visit@example.invalid"} }).success).toBe(true);
    expect(giftRequestSchema.safeParse({ action:"request", token, requestId:"122f5199-a522-4a12-8fd3-0962d39685e3", guests:2,
      preference:{kind:"preferred",days:["2027-07-10"]} }).success).toBe(false);
    expect(giftTicketResponseSchema.safeParse({ code: "MC-" + "A".repeat(48), expiresOn: "2027-06-01", state: "open", availability: "known",
      slots: [], buyerEmail: "order@example.invalid" }).success).toBe(false);
  });
});
