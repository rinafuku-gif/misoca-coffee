import { readPurchaseTransportBytes } from "@/features/shop/ledger/purchase-server-transport";
import { previousSiteOrigin, siteOrigin } from "@/shared/site-origin";

export async function POST(request: Request) {
  const response = (status:number) => new Response(null,{status,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"}});
  const origin = new URL(request.url).origin;
  if (![siteOrigin,previousSiteOrigin].includes(origin) || request.headers.get("origin") !== origin ||
      request.headers.get("sec-fetch-site") === "cross-site") return response(403);
  let token: string;
  try {
    token = new TextDecoder("utf-8",{fatal:true}).decode(
      await readPurchaseTransportBytes(request.body,320,AbortSignal.timeout(2000)));
  } catch { return response(400); }
  if (!/^[A-Za-z0-9_-]{1,240}\.[a-f0-9]{64}$/.test(token)) return response(400);
  try {
    const backend = process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
    if (!backend) return response(503);
    const target = new URL("/api/internal/customer-unsubscribe",backend);
    if (target.protocol !== "https:" || target.origin !== backend) return response(503);
    const stopped = await fetch(target,{method:"POST",body:token,signal:AbortSignal.timeout(5000),
      cache:"no-store",redirect:"error"});
    return response(stopped.status === 204 ? 204 : stopped.status === 404 ? 404 : 503);
  } catch { return response(503); }
}
