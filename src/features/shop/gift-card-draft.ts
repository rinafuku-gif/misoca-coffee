import { z } from "zod";
import { readPurchaseTransportBytes } from "./ledger/purchase-server-transport";

const field = z.string().trim().min(1).max(120);
const details = z.object({ relationship:field,occasion:field,thought:field }).strict();
const suggestions = z.array(z.string().trim().min(1).max(180)).length(3);

export function createGiftCardDraftHandler(options: {
  origin: string;
  generate(input: z.infer<typeof details>): Promise<unknown>;
}) {
  const reply = (status:number,options:string[] = []) => Response.json({options},{status,headers:{"cache-control":"no-store"}});
  return async (request:Request) => {
    const url=new URL(request.url);
    if (request.method !== "POST" || url.origin !== options.origin || url.search ||
        request.headers.get("origin") !== options.origin || request.headers.get("sec-fetch-site") === "cross-site") return reply(403);
    try {
      const bytes=await readPurchaseTransportBytes(request.body,2048,AbortSignal.timeout(2000));
      const input=details.safeParse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));
      if (!input.success || Object.values(input.data).some(value=>/@|https?:\/\/|(?:\d[ -]?){8}/i.test(value))) return reply(400);
      const result=suggestions.safeParse(await options.generate(input.data));
      return result.success && new Set(result.data).size === 3 ? reply(200,result.data) : reply(503);
    } catch { return reply(503); }
  };
}
