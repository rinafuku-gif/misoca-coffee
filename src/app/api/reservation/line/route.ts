import { z } from "zod";
import { readPurchaseTransportBytes } from "@/features/shop/ledger/purchase-server-transport";
import { getCalendarClient, getCalendarId } from "@/features/reservation/calendar-client";
import { createDirectReservationLine, verifyDirectReservationLine } from "@/features/reservation/direct-reservation-line";

export const runtime = "nodejs";
const body = z.discriminatedUnion("action",[
  z.object({action:z.literal("issue"),eventId:z.string(),cancellationToken:z.uuid()}).strict(),
  z.object({action:z.literal("claim"),challenge:z.string().max(1265),idToken:z.string().max(4096),accessToken:z.string().max(4096)}).strict(),
]);
const reply = (value:object,status=200) => Response.json(value,{status,headers:{
  "cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff",
}});
export async function POST(request:Request) {
  const key=process.env.MISOCA_DIRECT_RESERVATION_LINE_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return reply({},404);
  const url=new URL(request.url);
  if (url.search || request.headers.get("origin")!==url.origin ||
    request.headers.get("content-type")!=="application/json") return reply({},403);
  let input:z.infer<typeof body>;
  try {
    input=body.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(
      await readPurchaseTransportBytes(request.body,9600,AbortSignal.timeout(2000)))));
  } catch { return reply({},400); }
  try {
    const calendar=getCalendarClient(), calendarId=getCalendarId(), options={timeout:3500,retry:false};
    const service=createDirectReservationLine({key,now:Date.now,verify:verifyDirectReservationLine,
      async event(eventId) { return (await calendar.events.get({calendarId,eventId},options)).data; },
      async write(eventId,etag,fields) {
        await calendar.events.patch({calendarId,eventId,sendUpdates:"none",requestBody:{extendedProperties:{private:fields}}},
          {...options,headers:{"If-Match":etag}});
      },
    });
    if (input.action==="issue") {
      const challenge=await service.issue(input.eventId,input.cancellationToken);
      return challenge ? reply({challenge}) : reply({},403);
    }
    return await service.claim(input.challenge,input.idToken,input.accessToken) ? reply({linked:true}) : reply({},403);
  } catch { return reply({},503); }
}
