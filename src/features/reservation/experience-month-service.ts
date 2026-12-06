import { z } from "zod";
import { giftDateSchema } from "../shop/gift-ticket-contract";
import { dayAvailability } from "./experience-availability";
import { readExperienceCalendar } from "./experience-calendar-read";
import { calendarMonthBounds } from "./calendar-slot-state";

const minuteMs = 60_000;
const dayMs = 86_400_000;
const minutes = { start:z.number().int().min(0).max(1439), end:z.number().int().min(1).max(1440) };
const ledger = z.object({
  overrides: z.array(z.object({day:giftDateSchema.nullable(), weekday:z.number().int().min(0).max(6).nullable(),
    mode:z.enum(["allow","block"]),...minutes})),
  claims: z.array(z.object({day:giftDateSchema,...minutes})),
}).strict();

const time = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2,"0")}:${String(minute % 60).padStart(2,"0")}`;

async function readLedger(first: string, last: string) {
  const origin = process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
  const key = process.env.MISOCA_GIFT_CALENDAR_TOKEN;
  if (!origin || !key || !/^[a-f0-9]{64}$/.test(key)) throw Error("EXPERIENCE_AVAILABILITY_UNAVAILABLE");
  const endpoint = new URL(origin);
  if (endpoint.protocol !== "https:" || endpoint.origin !== origin) throw Error("EXPERIENCE_AVAILABILITY_UNAVAILABLE");
  endpoint.pathname = "/api/internal/roast-shared-time";
  const response = await fetch(endpoint,{
    method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(4000),
    headers:{authorization:`Bearer ${key}`,"content-type":"application/json"},
    body:JSON.stringify({action:"experience-month",first,last}),
  });
  if (!response.ok) throw Error("EXPERIENCE_AVAILABILITY_UNAVAILABLE");
  return ledger.parse(await response.json());
}

export async function getExperienceMonth(year:number, month:number, kind:"private"|"group", at = Date.now()) {
  const bounds = calendarMonthBounds(year,month);
  const first = bounds.timeMin.slice(0,10);
  const last = new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
  const [calendar,rules] = await Promise.all([readExperienceCalendar(year,month),readLedger(first,last)]);
  const occupied = [
    ...calendar.occupied,
    ...rules.claims.map(row => {
      const midnight=Date.parse(row.day+"T00:00:00+09:00");
      return {start:midnight+row.start*minuteMs,end:midnight+row.end*minuteMs};
    }),
  ];
  const closures = rules.overrides.flatMap(row => row.day === null && row.weekday !== null && row.mode === "block"
    ? [{kind:"weekly" as const,weekday:row.weekday,hours:{start:row.start,end:row.end}}] : []);
  const overrides = rules.overrides.flatMap(row => row.day
    ? [{day:row.day,mode:row.mode,hours:{start:row.start,end:row.end}}] : []);
  const published = calendar.published.filter(slot => slot.kind === kind);
  // Candidate requests can be made in half-hour increments. Only the shop's
  // approval turns a request into a scheduled booking.
  const requestStarts=Array.from({length:45},(_,i)=>i*30);
  return Array.from({length:new Date(Date.UTC(year,month,0)).getUTCDate()},(_,i)=>{
    const day=new Date(Date.parse(first+"T00:00:00Z")+i*dayMs).toISOString().slice(0,10);
    const value=dayAvailability({day,at,published,occupied,calendarBusy:calendar.calendarBusy,closures,overrides,requestStarts,durationMinutes:90});
    const midnight=Date.parse(day+"T00:00:00+09:00");
    return {day,status:value.status,starts:value.status==="immediate"
      ? [...new Set(value.slots.map(slot=>time((slot.start-midnight)/minuteMs)))].sort()
      : value.requests.map(time), requestStarts: value.requests.map(time), reasons:value.reasons};
  });
}

export async function canAcceptExperienceTime(day: string, start: string, kind: "private" | "group", end?: string) {
  const [year,month]=giftDateSchema.parse(day).split("-").map(Number);
  const [calendar,rules]=await Promise.all([readExperienceCalendar(year,month),readLedger(day,day)]);
  const startAt=Date.parse(`${day}T${start}:00+09:00`);
  const endAt=end ? Date.parse(`${day}T${end}:00+09:00`) :
    calendar.published.find(item=>item.start===startAt && item.kind===kind)?.end;
  if (!endAt || endAt<=startAt) return false;
  const result=dayAvailability({
    day,at:Date.now(),published:[{start:startAt,end:endAt,kind}],
    occupied: [], calendarBusy:calendar.calendarBusy, requestStarts:[],durationMinutes:90,
    closures:rules.overrides.flatMap(row=>row.day===null&&row.weekday!==null&&row.mode==="block"
      ? [{kind:"weekly" as const,weekday:row.weekday,hours:{start:row.start,end:row.end}}] : []),
    overrides:rules.overrides.flatMap(row=>row.day
      ? [{day:row.day,mode:row.mode,hours:{start:row.start,end:row.end}}] : []),
  });
  // The existing shared-slot acquisition decides whether the booking itself
  // can still be reserved, including occupancy that appeared after this read.
  return result.slots.length===1;
}
