import { describe, expect, it, vi } from "vitest";
import { createGiftCardDraftHandler } from "../gift-card-draft";

const origin = "https://test.example.invalid";
const input = { relationship: "友人", occasion: "誕生日", thought: "いつもありがとう" };
const request = (body: object, sender = origin) => new Request(origin + "/api/ec/gift-card-draft", {
  method: "POST", headers: { origin: sender }, body: JSON.stringify(body),
});

describe("gift card suggestions", () => {
  it("returns three distinct simulated suggestions and refuses unexpected destinations", async () => {
    const options = ["おめでとう", "いつもありがとう", "素敵な一年を"];
    const generate = vi.fn(async () => options);
    const handle = createGiftCardDraftHandler({ origin, generate });
    const response = await handle(request(input));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ options });
    expect(await handle(request(input, "https://other.example.invalid"))).toHaveProperty("status", 403);
    expect(await handle(request({ ...input, thought: "user@example.invalid" }))).toHaveProperty("status", 400);
    expect(generate).toHaveBeenCalledExactlyOnceWith(input);
  });

  it("leaves the manual message available when generation fails", async () => {
    const handle = createGiftCardDraftHandler({ origin, generate: async () => { throw new Error("simulated"); } });
    const response = await handle(request(input));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ options: [] });
  });
});
