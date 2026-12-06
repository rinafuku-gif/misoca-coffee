import { canAcceptExperienceTime, getExperienceMonth } from "@/features/reservation/experience-month-service";
import { previousSiteOrigin, siteOrigin } from "@/shared/site-origin";
import { dueExperienceReminder, experienceReminderCopy } from "@/features/reservation/experience-reminders";
import { preparationLink } from "@/features/reservation/experience-preparation-link";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createGiftCalendar, GiftCalendarConflict, giftCalendarTrial } from "@/features/reservation/gift-calendar";
import { giftCalendarInput } from "@/features/reservation/gift-calendar-contract";
import { getCalendarClient, getCalendarId } from "@/features/reservation/calendar-client";
import { readPurchaseTransportBytes } from "@/features/shop/ledger/purchase-server-transport";

import { customerCalendarActivity, directCalendarReminderBookings, previewDirectCalendarReminders } from "@/features/reservation/calendar-bookings";

export const runtime = "nodejs";
const json = (value: object, status = 200) => Response.json(value, { status, headers: {
  "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer",
} });
export async function POST(request: Request) {
  const token = process.env.MISOCA_GIFT_CALENDAR_TOKEN;
  const trialToken = process.env.MISOCA_GIFT_CALENDAR_TRIAL_TOKEN;
  const configured = (value: string | undefined) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  if (!configured(token) && !configured(trialToken)) return json({ error: "GIFT_CALENDAR_UNAVAILABLE" }, 503);
  const sent = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  const authenticated = (value: string | undefined) => Boolean(sent && value && /^[a-f0-9]{64}$/.test(value)
    && timingSafeEqual(Buffer.from(sent, "hex"), Buffer.from(value, "hex")));
  const trial = trialToken !== token && authenticated(trialToken);
  if ((!authenticated(token) && !trial) || request.headers.has("cookie") || request.headers.has("origin")) {
    return json({ error: "GIFT_CALENDAR_DENIED" }, 403);
  }
  if (new URL(request.url).search || request.headers.get("content-type") !== "application/json") return json({ error: "GIFT_CALENDAR_INVALID" }, 400);
  let input: unknown;
  try {
    const bytes = await readPurchaseTransportBytes(request.body, 2048, AbortSignal.timeout(2000));
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { return json({ error: "GIFT_CALENDAR_INVALID" }, 400); }
  const parsed = giftCalendarInput.safeParse(input);
  if (!parsed.success) return json({ error: "GIFT_CALENDAR_INVALID" }, 400);
  const command = parsed.data;
  if ((command.action === "cancel-trial" || command.action === "prepare-trial" || command.action === "cleanup-trial" || command.action === "confirm-ordinary-trial") && !trial) return json({ error: "GIFT_CALENDAR_DENIED" }, 403);
  try {
    if (command.action === "experience-request-times") {
      if (trial) return json({error:"GIFT_CALENDAR_DENIED"},403);
      const dates=await Promise.all(command.slots.map(async slot=>{
        const [year,month]=slot.day.split("-").map(Number);
        const days=await getExperienceMonth(year,month,command.kind);
        const day=days.find(value=>value.day===slot.day);
        return day?.requestStarts.includes(slot.start)===true;
      }));
      return json({allowed:dates.every(Boolean)});
    }
    if (command.action === "experience-availability-admin") {
      if (trial) return json({error:"GIFT_CALENDAR_DENIED"},403);
      const [year,month]=command.month.split("-").map(Number);
      const now=new Date(Date.now()+9*3_600_000);
      const distance=(year-now.getUTCFullYear())*12+month-now.getUTCMonth()-1;
      if(distance < 0 || distance > 6) return json({error:"GIFT_CALENDAR_INVALID"},400);
      const days=await getExperienceMonth(year,month,"private");
      return json({days:days.map(({day,reasons})=>({day,reasons}))});
    }
    const calendar = getCalendarClient();
    const calendarId = getCalendarId();
    const timeout = { timeout: 3500, retry: false };
    if (command.action === "customer-history") {
      const ownerBridge = process.env.MISOCA_PURCHASE_SERVER_KEY;
      if (trial || !configured(ownerBridge)) return json({error:"GIFT_CALENDAR_DENIED"},403);
      const now = Date.now();
      const { scope, at } = command;
      const condition = scope.action === "search" ? scope.query : scope.email;
      const signature = createHmac("sha256",ownerBridge!)
        .update(JSON.stringify(["misoca:customer-history:v2", at, scope.action, condition])).digest();
      if (at > now + 5_000 || at < now - 30_000 || !timingSafeEqual(signature, Buffer.from(command.proof,"hex"))) {
        return json({error:"GIFT_CALENDAR_DENIED"},403);
      }
      const events = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 8; page++) {
        const data = (await calendar.events.list({calendarId,singleEvents:true,maxResults:250,pageToken,
          timeMin:new Date(now-730*86_400_000).toISOString(),timeMax:new Date(now+366*86_400_000).toISOString()},timeout)).data;
        events.push(...data.items ?? []);
        pageToken = data.nextPageToken ?? undefined;
        if (!pageToken) {
          const term = condition.toLowerCase();
          const matching = customerCalendarActivity(events)
            .filter(row => scope.action === "history" ? row.email === term
              : row.email.includes(term) || row.name.toLowerCase().includes(term) || Boolean(row.lineName?.toLowerCase().includes(term)))
            .sort((a,b) => b.happenedAt - a.happenedAt || a.recordId.localeCompare(b.recordId));
          if (scope.action === "history") {
            return matching.length <= 150 ? json({rows:matching}) : json({error:"CUSTOMER_HISTORY_INCOMPLETE"},503);
          }
          const seen = new Set<string>();
          const rows = [];
          for (const row of matching) {
            if (seen.has(row.email)) continue;
            seen.add(row.email);
            rows.push({...row,lineName:null});
            if (rows.length === 101) break;
          }
          return json({rows});
        }
      }
      return json({error:"CUSTOMER_HISTORY_INCOMPLETE"},503);
    }
    if (command.action === "reminder-preview") {
      if (trial) return json({error:"GIFT_CALENDAR_DENIED"},403);
      if (Math.abs(command.at-Date.now()) > 30 * 60_000) return json({error:"GIFT_CALENDAR_INVALID"},400);
      const jst = new Date(command.at + 9 * 3_600_000).toISOString().slice(0, 10);
      const today = Date.parse(jst + "T00:00:00+09:00");
      const days = await Promise.all([1,7].map(async day => {
        const timeMin = new Date(today + day * 86_400_000).toISOString();
        const timeMax = new Date(today + (day+1) * 86_400_000).toISOString();
        const page = await calendar.events.list({calendarId,timeMin,timeMax,singleEvents:true,maxResults:250},timeout);
        if (page.data.nextPageToken) throw Error("REMINDER_CALENDAR_INCOMPLETE");
        return page.data.items ?? [];
      }));
      const events = days.flat();
      const configuredOrigin = process.env.MISOCA_PURCHASE_SITE_ORIGIN;
      const origin = configuredOrigin === previousSiteOrigin ? siteOrigin : configuredOrigin;
      const backend = process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
      const key = process.env.MISOCA_PURCHASE_SERVER_KEY;
      if (!origin || !backend || !configured(key) || !key) return json({due:previewDirectCalendarReminders(events,command.at)});
      const target = new URL("/api/internal/experience-preparation",backend);
      if (target.protocol !== "https:" || target.origin !== backend) throw Error("PREPARATION_ORIGIN_UNAVAILABLE");
      const due = directCalendarReminderBookings(events).flatMap(booking => {
        const stage = dueExperienceReminder(booking,command.at);
        return stage ? [{booking,stage}] : [];
      });
      for (let offset=0;offset<due.length;offset+=50) {
        const group = due.slice(offset,offset+50);
        const response = await fetch(target,{
          method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000),
          headers:{authorization:"Bearer "+key,"content-type":"application/json"},
          body:JSON.stringify({action:"answered",references:group.map(row=>row.booking.id)}),
        });
        if (!response.ok) throw Error("PREPARATION_STATUS_UNAVAILABLE");
        const {references} = await response.json() as {references:string[]};
        for (const {booking,stage} of group) {
          const url = preparationLink(origin,key,{
            kind:"calendar",eventId:booking.calendarEventId,reservationRef:booking.id,startsAt:booking.startsAt,
          });
          experienceReminderCopy({...booking,preparation:{url,answered:references.includes(booking.id)}},stage);
        }
      }
      return json({due:due.length});
    }
    if (command.action === "prepare-trial" || command.action === "cleanup-trial") {
      const day = giftCalendarTrial.day;
      const targets = giftCalendarTrial.starts.map((start,index) => ({
        id:giftCalendarTrial.eventIds[index], start:day + "T" + start + ":00+09:00",
        end:day + (index === 0 ? "T03:30:00+09:00" : "T05:30:00+09:00"),
      }));
      const list = async (target: typeof targets[number]) => {
        const result = await calendar.events.list({
          calendarId,timeMin:target.start,timeMax:target.end,singleEvents:true,maxResults:250,
        },timeout);
        if (result.data.nextPageToken) throw Error("TRIAL_CALENDAR_INCOMPLETE");
        return result.data.items ?? [];
      };
      const isTrial = (event: Awaited<ReturnType<typeof list>>[number], target: typeof targets[number]) =>
        event.id === target.id && event.summary === giftCalendarTrial.title
        && event.extendedProperties?.private?.[giftCalendarTrial.property] === giftCalendarTrial.id
        && !event.extendedProperties?.private?.misocaRoastGiftBooking && !event.attendees?.length && !event.recurringEventId
        && Date.parse(event.start?.dateTime ?? "") === Date.parse(target.start)
        && Date.parse(event.end?.dateTime ?? "") === Date.parse(target.end);
      let changed = 0;
      if (command.action === "prepare-trial") {
        const existing = await Promise.all(targets.map(list));
        if (existing.some((rows,index) => rows.length && (rows.length!==1 || !isTrial(rows[0],targets[index])))) {
          return json({error:"TRIAL_CALENDAR_CONFLICT"},409);
        }
        for (const [index,target] of targets.entries()) {
          if (existing[index].length) continue;
          if ((await list(target)).length) return json({error:"TRIAL_CALENDAR_CONFLICT"},409);
          await calendar.events.insert({calendarId,sendUpdates:"none",requestBody:{
            id:target.id,summary:giftCalendarTrial.title,visibility:"private",
            start:{dateTime:target.start},end:{dateTime:target.end},reminders:{useDefault:false,overrides:[]},
            extendedProperties:{private:{[giftCalendarTrial.property]:giftCalendarTrial.id}},
          }},timeout);
          changed++;
        }
      } else {
        for (const target of targets) {
          const found=(await list(target)).find(event=>event.id===target.id);
          if (!found) continue;
          if (!found.etag || !isTrial(found,target)) return json({error:"TRIAL_CALENDAR_CONFLICT"},409);
          await calendar.events.delete({calendarId,eventId:target.id,sendUpdates:"none"},{
            ...timeout,headers:{"If-Match":found.etag},
          });
          changed++;
        }
      }
      const verified = await Promise.all(targets.map(list));
      const agreed = command.action === "prepare-trial"
        ? verified.every((rows,index)=>rows.length===1 && isTrial(rows[0],targets[index]))
        : verified.every((rows,index)=>rows.every(event=>event.id!==targets[index].id));
      return agreed ? json({changed}) : json({error:"TRIAL_CALENDAR_UNCONFIRMED"},503);
    }
    const experience = "experience" in command ? command.experience : undefined;
    if (trial && experience) return json({error:"GIFT_CALENDAR_DENIED"},403);
    const port = createGiftCalendar({
      async list(timeMin, timeMax) {
        const result = await calendar.events.list({ calendarId, timeMin, timeMax, singleEvents: true, maxResults: 250, orderBy: "startTime" }, timeout);
        if (result.data.nextPageToken) throw new Error("GIFT_CALENDAR_INCOMPLETE");
        return result.data.items ?? [];
      },
      async patch(eventId, etag, requestBody) {
        try {
          await calendar.events.patch({ calendarId, eventId, requestBody: trial ? { ...requestBody, reminders: { useDefault: false, overrides: [] } } : requestBody, sendUpdates: "none" }, { ...timeout, headers: { "If-Match": etag } });
        } catch (error) {
          if (error && typeof error === "object" && "code" in error && String(error.code) === "412") throw new GiftCalendarConflict();
          throw error;
        }
      },
    }, Date.now, trial, experience);
    if (command.action === "confirm-ordinary-trial") {
      // Mock payment only: reuse the Calendar write boundary without reaching Stripe,
      // the customer confirmation, the store email, or the LINE reporting hooks.
      return json({state:await port.confirm({action:"confirm",bookingId:giftCalendarTrial.ordinaryId,
        guests:2,slot:command.slot,previous:null})});
    }
    if (command.action === "cancel") return json({ state: await port.cancel(command) });
    if (command.action === "cancel-trial") return json({ state: await port.cancelTrial(command) });
    if (command.action === "available") return json({ slots: await port.available() });
    if (command.action === "release") return json({ state: await port.release(command) });
    if (command.action === "confirm" && !trial &&
        !await canAcceptExperienceTime(command.slot.day,command.slot.start,command.experience ?? "private")) return json({state:"unavailable"});
    return json({ state: command.action === "confirm" ? await port.confirm(command) : await port.observe(command) });
  } catch { return json({ error: "GIFT_CALENDAR_UNAVAILABLE" }, 503); }
}
