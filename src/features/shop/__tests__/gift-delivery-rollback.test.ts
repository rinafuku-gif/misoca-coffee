import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it.each([["link", "purchaser-link"], ["buyer-only", "buyer"]])(
  "sets the new checkout delivery mode without removing compatibility with stored forms",
  async (mode, destination) => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_MISOCA_PURCHASER_GIFT_MODE", mode);
    const { emptyGiftDelivery, giftDeliveryWire, giftDeliverySchema } = await import("../gift-delivery");
    expect(giftDeliveryWire(emptyGiftDelivery)).toEqual({ destination });
    expect(giftDeliverySchema.safeParse({ destination: "purchaser-link" }).success).toBe(true);
    expect(giftDeliverySchema.safeParse({ destination: "recipient", recipientEmail: "fixture@example.invalid" }).success).toBe(true);
  },
);
