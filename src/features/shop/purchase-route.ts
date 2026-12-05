import { after } from "next/server";
import { analyticsBrowserContext } from "@/features/discovery/analytics-browser-context";
import { analyticsMeasurementId, rememberAnalyticsContext, reportConfirmedAnalytics } from "@/features/discovery/confirmed-analytics-runtime";
import { purchaserStatusSchema } from "./purchaser-status";
import { giftTicketResponseSchema } from "./gift-ticket-contract";
import { siteOrigin, previousSiteOrigin } from "../../shared/site-origin";
import { createPurchaseWebsiteProxy } from "./ledger/purchase-server-transport";
import { createVercelPurchaseClientIdentity } from "./ledger/purchase-client-identity";

/** Named server-only settings, never NEXT_PUBLIC_*, request hosts or defaults.
 * Missing settings preserve the current closed route. Sales remain separately
 * paused in website policy and in the prelaunch backend configuration.
 */
async function handleWebsitePurchase(request: Request, catalogView?: "experience") {
  try {
    const configuredOrigin = process.env.MISOCA_PURCHASE_SITE_ORIGIN;
    const requestOrigin = new URL(request.url).origin;
    const productionOrigins = [siteOrigin, previousSiteOrigin];
    const buyerOrigin = configuredOrigin && productionOrigins.includes(configuredOrigin) && productionOrigins.includes(requestOrigin)
      ? requestOrigin
      : configuredOrigin;
    const backendOrigin = process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
    const serverKey = process.env.MISOCA_PURCHASE_SERVER_KEY;
    if (!buyerOrigin || !backendOrigin || !serverKey || process.env.VERCEL !== "1" || process.env.MISOCA_PURCHASE_IP_SOURCE !== "vercel-direct-v1") throw Error();
    const path = new URL(request.url).pathname;
    let giftApplication = false;
    const context = ["/api/ec/purchase/checkout","/api/ec/purchase/status","/api/ec/purchase/gift-ticket"].includes(path)
      ? analyticsBrowserContext(request.headers.get("cookie") ?? "", analyticsMeasurementId()) : null;
    // The proxy authorizes and bounds the request. Only parse the clone of a
    // verified, size-limited ticket request after the upstream response.
    const input = context && path.endsWith("/gift-ticket") ? request.clone() : null;
    const response = await createPurchaseWebsiteProxy({ siteOrigin: buyerOrigin, backendOrigin, serverKey,
      clientIdentity: createVercelPurchaseClientIdentity(serverKey), catalogView, send: request => fetch(request) })(request);
    if (response.ok && context) {
      try {
        if (input) giftApplication = (await input.json()).action === "request";
        const result = await response.clone().json();
        if (path.endsWith("/checkout") && result.checkoutUrl) {
          const parsed=purchaserStatusSchema.safeParse(result.status);
          if (parsed.success) await rememberAnalyticsContext({order:parsed.data.orderReference},context);
        } else if (path.endsWith("/status")) {
          const parsed = purchaserStatusSchema.safeParse(result.status);
          if (parsed.success && parsed.data.payment === "confirmed" && parsed.data.items.length
              && parsed.data.createdAt >= Date.now()-3*86_400_000) {
            const order=parsed.data;
            after(()=>reportConfirmedAnalytics({...context,name:"purchase",reference:order.orderReference,
              value:order.items.reduce((sum,line)=>sum+line.unitPrice*line.quantity,0),
              items:order.items.map(line=>({itemId:line.skuId,unitPrice:line.unitPrice,quantity:line.quantity})),
            }).then(()=>undefined));
          }
        } else if (giftApplication) {
          const parsed=giftTicketResponseSchema.safeParse(result);
          if (parsed.success && parsed.data.state==="requested") {
            await rememberAnalyticsContext({ticket:parsed.data.code},context);
          }
          if (parsed.success && parsed.data.state==="confirmed") {
            const reference=parsed.data.code;
            after(()=>reportConfirmedAnalytics({...context,name:"booking_complete",channel:"ticket",reference}).then(()=>undefined));
          }
        }
      } catch { /* Analytics never changes order or booking responses. */ }
    }
    return response;
  } catch {
    return Response.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503, headers: {
      "cache-control": "no-store, private", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, nofollow",
    } });
  }
}

export function handlePurchaseRoute(request: Request) {
  return handleWebsitePurchase(request);
}

export function handleExperienceStockCatalog(request: Request) {
  return handleWebsitePurchase(request, "experience");
}
