import { describe, expect, it, vi } from "vitest";
import { createConfirmedAnalyticsSender } from "./confirmed-analytics";

const fixture = { reference: "private-order-reference", clientId: "123.456", sessionId: 123, name: "purchase", value: 8800, items: [{ itemId: "roasting-gift", unitPrice: 8800, quantity: 1 }] } as const;
const purchase = { ...fixture, items: [...fixture.items] };
function setup(send: typeof fetch) {
  const held = new Set();
  return createConfirmedAnalyticsSender({
    measurementId: "G-FIXTURE", protocolSecret: "fixture", referenceKey: "x".repeat(32),
    receipts: { async claimOnce(id) { if (held.has(id)) return false; held.add(id); return true; } }, send,
  });
}
describe("confirmed commerce analytics", () => {
  it("emits once across concurrent confirmations and omits the receipt reference", async () => {
    const mock = vi.fn(async (_url: URL | Request | string, _init?: RequestInit) => new Response(null, { status: 204 }));
    const publish = setup(mock);
    expect(await Promise.all([publish(purchase), publish(purchase)])).toEqual(["accepted", "duplicate"]);
    const body = String(mock.mock.calls[0][1]?.body);
    expect(body).not.toContain(fixture.reference);
    expect(JSON.parse(body).events[0].params.transaction_id).toMatch(/^[a-f0-9]{64}$/);
  });
  it("holds the claim if the outcome is unknown and rejects unexpected fields", async () => {
    const publish = setup(async () => { throw Error("network"); });
    const event = { reference: "private-booking", clientId: "123.456", sessionId: 123, name: "booking_complete", channel: "ticket" } as const;
    expect(await publish(event)).toBe("unconfirmed");
    expect(await publish(event)).toBe("duplicate");
    await expect(publish({ ...event, email: "fixture@example.com" } as typeof event)).rejects.toThrow();
  });
});
