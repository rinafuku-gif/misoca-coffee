import { analyticsGroups } from "@/features/discovery/site-analytics-dimensions";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { exchangeSiteAnalyticsAccess } from "@/features/discovery/google-analytics-federation";
import { createSiteAnalyticsReader } from "@/features/discovery/site-analytics-reader";
import { readPurchaseTransportBytes } from "@/features/shop/ledger/purchase-server-transport";

export const runtime = "nodejs";

const requestSchema = z.object({
  at: z.number().int().positive(),
  from: z.iso.date(),
  to: z.iso.date(),
  group: z.enum(analyticsGroups),
  proof: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const json = (data: object, status = 200) => Response.json(data, { status, headers: {
  "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer",
}});

export async function POST(request: Request) {
  const key = process.env.MISOCA_PURCHASE_SERVER_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key) || process.env.VERCEL_ENV !== "production") {
    return json({ state: "disconnected" }, 503);
  }
  if (request.headers.has("cookie") || request.headers.has("origin")) return json({ error: "DENIED" }, 403);
  if (request.headers.get("content-type") !== "application/json" || new URL(request.url).search) {
    return json({ error: "INVALID_REQUEST" }, 400);
  }
  let raw: unknown;
  try {
    const bytes = await readPurchaseTransportBytes(request.body, 1024, AbortSignal.timeout(2000));
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { return json({ error: "INVALID_REQUEST" }, 400); }
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "INVALID_REQUEST" }, 400);
  const { from, to, group, at, proof } = parsed.data;
  const signed = createHmac("sha256", key).update(JSON.stringify(["misoca:site-analytics:v1", at, from, to, group])).digest();
  const now = Date.now();
  if (at < now - 30_000 || at > now + 5000 || !timingSafeEqual(signed, Buffer.from(proof, "hex"))) {
    return json({ error: "DENIED" }, 403);
  }
  const fromAt = Date.parse(from), toAt = Date.parse(to);
  if (toAt < fromAt || toAt - fromAt > 92 * 86_400_000 || toAt > now + 86_400_000) {
    return json({ error: "INVALID_REQUEST" }, 400);
  }
  const oidc = request.headers.get("x-vercel-oidc-token");
  if (!oidc) return json({ state: "disconnected" }, 503);
  try {
    const read = createSiteAnalyticsReader(() => exchangeSiteAnalyticsAccess(oidc));
    const values = await read({ startDate: from, endDate: to }, group);
    return json({ state: "connected", ...values });
  } catch { return json({ state: "disconnected" }, 503); }
}
