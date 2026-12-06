import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { previousSiteOrigin, siteOrigin } from "@/shared/site-origin";
import { sendExperienceReminderEmail } from "@/shared/email/mail";
import { getCalendarClient, getCalendarId } from "@/features/reservation/calendar-client";
import { directCalendarReminderBookings } from "@/features/reservation/calendar-bookings";
import { preparationLink, readPreparationToken } from "@/features/reservation/experience-preparation-link";
import { dueExperienceReminder, experienceBookingContact, experienceReminderCopy } from "@/features/reservation/experience-reminders";
import { isExperienceReminderRun } from "@/features/reservation/live-experience-reminders";
import { readPurchaseTransportBytes } from "@/features/shop/ledger/purchase-server-transport";

export const runtime = "nodejs";
const day = 86_400_000;
const ref = z.string().regex(/^[a-f0-9]{64}$/);
const calendarCommand = z.object({
  action: z.literal("calendar"), scheduledAt: z.number().int().positive(), id: ref.optional(),
}).strict();
const emailCommand = z.object({
  action: z.literal("email"), scheduledAt: z.number().int().positive(), stage: z.enum(["week","day"]),
  contact: experienceBookingContact, revision: z.number().int().positive(), startsAt: z.number().int().positive(), form: z.string().min(40).max(512),
}).strict();
const requestSchema = z.discriminatedUnion("action",[calendarCommand,emailCommand]);
const headers = {"cache-control":"private, no-store","x-robots-tag":"noindex, nofollow","referrer-policy":"no-referrer"};
const reply = (status:number) => new Response(null,{status,headers});
const keyPattern = /^[a-f0-9]{64}$/;

export async function POST(request: Request) {
  const key = process.env.MISOCA_PURCHASE_SERVER_KEY;
  const auth = request.headers.get("authorization")?.match(/^Reminder ([a-f0-9]{64})$/)?.[1];
  if (!key || !keyPattern.test(key) || !auth || request.headers.has("cookie") || request.headers.has("origin"))
    return reply(403);
  if (request.headers.get("content-type") !== "application/json" || new URL(request.url).search) return reply(400);
  let raw: string, command: unknown;
  try {
    raw = new TextDecoder("utf-8",{fatal:true}).decode(await readPurchaseTransportBytes(request.body,4096,AbortSignal.timeout(2000)));
    const signature = createHmac("sha256",key).update("misoca:experience-reminders:v1\0"+raw).digest();
    if (!timingSafeEqual(signature,Buffer.from(auth,"hex"))) return reply(403);
    command = JSON.parse(raw);
  } catch { return reply(400); }
  const parsed = requestSchema.safeParse(command);
  const now = Date.now();
  if (!parsed.success || !isExperienceReminderRun(parsed.data.scheduledAt,now)) return reply(400);
  const input = parsed.data;
  const configuredOrigin = process.env.MISOCA_PURCHASE_SITE_ORIGIN;
  const origin = configuredOrigin === previousSiteOrigin ? siteOrigin : configuredOrigin;
  if (origin !== siteOrigin) return reply(503);
  if (input.action === "email") {
    // The production origin and environment both have to match before dispatch.
    if (process.env.VERCEL_ENV !== "production" || new URL(request.url).origin !== siteOrigin) return reply(403);
    const form = readPreparationToken(key,input.form,now);
    if (!form || form.startsAt !== input.startsAt) return reply(400);
    const booking = {id:form.reservationRef,kind:form.kind === "calendar" ? "direct" as const : "gift" as const,
      revision:input.startsAt,state:"confirmed" as const,startsAt:input.startsAt,changedAt:0,
      contact:{...input.contact,line:null}};
    if (dueExperienceReminder(booking,input.scheduledAt) !== input.stage) return reply(400);
    try {
      if (form.kind === "calendar") {
        const {data}=await getCalendarClient().events.get({calendarId:getCalendarId(),eventId:form.eventId},{timeout:3500,retry:false});
        const current=directCalendarReminderBookings([data]).find(row=>row.id===form.reservationRef);
        if (!current || current.startsAt!==input.startsAt || current.revision!==input.revision ||
            current.contact.email.toLowerCase()!==input.contact.email.toLowerCase() ||
            current.contact.realName!==input.contact.realName ||
            dueExperienceReminder(current,input.scheduledAt)!==input.stage) return reply(409);
      }
      const claim = await fetch(internalTarget("/api/internal/experience-reminder-receipts"),{
        method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(3500),
        headers:{authorization:"Bearer "+key,"content-type":"application/json"},
        body:JSON.stringify({kind:booking.kind,id:booking.id,revision:input.revision,stage:input.stage,scheduledAt:input.scheduledAt}),
      });
      if (claim.status===409) return reply(409);
      if (!claim.ok) return reply(503);
      const {answered} = z.object({answered:z.boolean()}).strict().parse(await claim.json());
      const url = new URL("/experience/preparation",origin);
      url.hash = new URLSearchParams({form:input.form}).toString();
      const copy = experienceReminderCopy({...booking,preparation:{url:url.href,answered}},input.stage);
      if (!isExperienceReminderRun(input.scheduledAt,Date.now())) return reply(503);
      await sendExperienceReminderEmail(input.contact.email,copy.email);
      return reply(204);
    } catch { return reply(503); }
  }
  try {
    const calendar = getCalendarClient(), calendarId = getCalendarId();
    const today = Math.floor((input.scheduledAt+9*3_600_000)/day)*day-9*3_600_000;
    const pages = await Promise.all([1,7].map(async days => {
      const {data} = await calendar.events.list({calendarId,singleEvents:true,maxResults:250,
        timeMin:new Date(today+days*day).toISOString(),timeMax:new Date(today+(days+1)*day).toISOString()},
      {timeout:3500,retry:false});
      if (data.nextPageToken) throw Error("EXPERIENCE_REMINDER_CALENDAR_INCOMPLETE");
      return data.items ?? [];
    }));
    const bookings = directCalendarReminderBookings(pages.flat()).filter(row=>
      (!input.id || row.id===input.id) && dueExperienceReminder(row,input.scheduledAt)!==null);
    if (bookings.length>250) return reply(503);
    const answered = await checkAnswered(key,bookings.map(row=>row.id));
    const rows = bookings.map(({calendarEventId,...booking})=>({...booking,preparation:{
      url:preparationLink(origin,key,{kind:"calendar",eventId:calendarEventId,reservationRef:booking.id,startsAt:booking.startsAt}),
      answered:answered.has(booking.id),
    }}));
    return Response.json({rows},{headers});
  } catch { return reply(503); }
}

async function checkAnswered(key:string, ids:readonly string[]) {
  const selected = new Set<string>();
  const target = internalTarget("/api/internal/experience-preparation");
  for (let offset=0;offset<ids.length;offset+=50) {
    const response = await fetch(target,{method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000),
      headers:{authorization:"Bearer "+key,"content-type":"application/json"},
      body:JSON.stringify({action:"answered",references:ids.slice(offset,offset+50)}),
    });
    if (!response.ok) throw Error("PREPARATION_STATUS_UNAVAILABLE");
    const result=z.object({references:z.array(z.string()).max(50)}).parse(await response.json());
    result.references.forEach(reference=>selected.add(reference));
  }
  return selected;
}

function internalTarget(path:string) {
  const backend = process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
  const target = new URL(path,backend);
  if (target.protocol!=="https:" || target.origin!==backend) throw Error("PREPARATION_ORIGIN_UNAVAILABLE");
  return target;
}
