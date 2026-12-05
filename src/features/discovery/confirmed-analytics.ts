import { createHmac } from "node:crypto";
import { z } from "zod";

const reference = z.string().min(1).max(160).regex(/^[A-Za-z0-9_-]+$/);
const clientId = z.string().regex(/^\d{1,20}\.\d{1,20}$/);
const item = z.object({
  itemId: reference, unitPrice: z.number().int().nonnegative(),
  quantity: z.number().int().positive().max(20),
}).strict();
const context = {
  reference,
  clientId,
  sessionId: z.number().int().positive(),
};
export const confirmedAnalyticsSchema = z.discriminatedUnion("name", [
  z.object({ ...context, name: z.literal("purchase"), value: z.number().int().nonnegative(), items: z.array(item).min(1).max(20) }).strict(),
  z.object({ ...context, name: z.literal("booking_complete"), channel: z.enum(["ticket", "direct", "group"]) }).strict(),
]);
export type ConfirmedAnalytics = z.input<typeof confirmedAnalyticsSchema>;

/** The store must make the claim atomic across processes. On an ambiguous
 * transport failure the claim stays held, so an accepted event cannot replay. */
type ReceiptStore = {
  claimOnce: (id: string) => Promise<boolean>;
  mark?: (id: string, outcome: "accepted" | "unconfirmed") => Promise<void>;
};

export function createConfirmedAnalyticsSender(config: {
  measurementId: string;
  protocolSecret: string;
  referenceKey: string;
  receipts: ReceiptStore;
  send?: typeof fetch;
}) {
  if (!/^G-[A-Z0-9]+$/.test(config.measurementId) || !config.protocolSecret || config.referenceKey.length < 32)
    throw Error("ANALYTICS_SENDER_UNAVAILABLE");
  const endpoint = new URL("https://www.google-analytics.com/mp/collect");
  endpoint.searchParams.set("measurement_id", config.measurementId);
  endpoint.searchParams.set("api_secret", config.protocolSecret);
  const send = config.send ?? fetch;

  return async function sendConfirmed(raw: ConfirmedAnalytics) {
    const event = confirmedAnalyticsSchema.parse(raw);
    const id = createHmac("sha256", config.referenceKey).update(event.name + ":" + event.reference).digest("hex");
    if (!await config.receipts.claimOnce(id)) return "duplicate";
    const params = event.name === "purchase"
      ? { transaction_id: id, currency: "JPY", value: event.value, items: event.items.map(line => ({
        item_id: line.itemId, price: line.unitPrice, quantity: line.quantity,
      })) }
      : { event_id: id, booking_channel: event.channel };
    let outcome: "accepted" | "unconfirmed" = "unconfirmed";
    try {
      const response = await send(endpoint, {
        method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ client_id: event.clientId, events: [{
          name: event.name, params: { ...params, session_id: event.sessionId, engagement_time_msec: 1 },
        }] }),
      });
      if (response.ok) outcome = "accepted";
    } catch { /* The receipt remains claimed after an unknown delivery result. */ }
    if (config.receipts.mark) await config.receipts.mark(id, outcome).catch(() => {});
    return outcome;
  };
}
