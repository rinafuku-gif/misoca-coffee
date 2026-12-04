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
    return await createPurchaseWebsiteProxy({ siteOrigin: buyerOrigin, backendOrigin, serverKey,
      clientIdentity: createVercelPurchaseClientIdentity(serverKey), catalogView, send: request => fetch(request) })(request);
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
