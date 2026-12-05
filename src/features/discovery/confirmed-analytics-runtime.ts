import type { AnalyticsBrowserContext } from "./analytics-browser-context";
import { createConfirmedAnalyticsSender, type ConfirmedAnalytics } from "./confirmed-analytics";

export function analyticsMeasurementId() {
  return process.env.NEXT_PUBLIC_GA_ID ?? "";
}

export async function reportConfirmedAnalytics(event: ConfirmedAnalytics) {
  const measurementId=analyticsMeasurementId();
  const protocolSecret=process.env.MISOCA_GA4_MEASUREMENT_PROTOCOL_SECRET;
  const referenceKey=process.env.MISOCA_PURCHASE_SERVER_KEY;
  const backend=process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
  if (!protocolSecret || !referenceKey || !backend || process.env.VERCEL_ENV!=="production") return "unavailable";
  try {
    const address=new URL("/api/internal/analytics-receipts",backend);
    if (address.protocol!=="https:" || address.origin!==backend || !address.hostname.endsWith(".workers.dev")) return "unavailable";
    const send=createConfirmedAnalyticsSender({measurementId,protocolSecret,referenceKey,receipts:{
      async claimOnce(receipt) {
        const response=await fetch(address,{
          method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000),
          headers:{authorization:"Bearer "+referenceKey,"content-type":"application/json"},
          body:JSON.stringify({receipt}),
        });
        if (response.status===204) return true;
        if (response.status===409) return false;
        throw Error("RECEIPT_UNAVAILABLE");
      },
      async mark(receipt,outcome) {
        const response = await fetch(address,{
          method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(2000),
          headers:{authorization:"Bearer "+referenceKey,"content-type":"application/json"},
          body:JSON.stringify({receipt,outcome}),
        });
        void response.body?.cancel().catch(()=>{});
      },
    }});
    return await send(event);
  } catch {return "unavailable";}
}

export async function rememberAnalyticsContext(reference:{order:string}|{ticket:string}, context:AnalyticsBrowserContext) {
  const key=process.env.MISOCA_PURCHASE_SERVER_KEY;
  const backend=process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
  if (!process.env.MISOCA_GA4_MEASUREMENT_PROTOCOL_SECRET || !key || !backend) return;
  try {
    const address=new URL("/api/internal/analytics-receipts",backend);
    if (address.protocol!=="https:" || address.origin!==backend || !address.hostname.endsWith(".workers.dev")) return;
    const response=await fetch(address,{
      method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(1800),
      headers:{authorization:"Bearer "+key,"content-type":"application/json"},
      body:JSON.stringify({...reference,...context}),
    });
    void response.body?.cancel().catch(()=>{});
  } catch { /* The checkout response remains available. */ }
}
