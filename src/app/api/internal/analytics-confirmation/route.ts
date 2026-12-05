import { timingSafeEqual } from "node:crypto";
import { confirmedAnalyticsSchema } from "@/features/discovery/confirmed-analytics";
import { reportConfirmedAnalytics } from "@/features/discovery/confirmed-analytics-runtime";
import { readPurchaseTransportBytes } from "@/features/shop/ledger/purchase-server-transport";

const reply = (status:number) => new Response(null,{status,headers:{
  "cache-control":"private, no-store","x-robots-tag":"noindex, nofollow",
}});
export async function POST(request:Request) {
  const key=process.env.MISOCA_PURCHASE_SERVER_KEY;
  const bearer=/^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("authorization")??"")?.[1];
  if (!key || !/^[a-f0-9]{64}$/.test(key) || !bearer ||
    !timingSafeEqual(Buffer.from(key,"hex"),Buffer.from(bearer,"hex")) ||
    request.headers.has("origin") || request.headers.has("cookie")) return reply(403);
  if (new URL(request.url).search || request.headers.get("content-type")!=="application/json") return reply(400);
  let raw:unknown;
  try {
    const bytes=await readPurchaseTransportBytes(request.body,4096,AbortSignal.timeout(2000));
    raw=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  } catch {return reply(400);}
  const data=confirmedAnalyticsSchema.safeParse(raw);
  if (!data.success) return reply(400);
  const outcome=await reportConfirmedAnalytics(data.data);
  return reply(outcome==="accepted" || outcome==="duplicate" ? 204 : 503);
}
