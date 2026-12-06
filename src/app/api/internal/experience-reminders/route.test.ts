import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issuePreparationToken } from "@/features/reservation/experience-preparation-link";
import { POST } from "./route";

const mail=vi.hoisted(()=>vi.fn());
vi.mock("@/shared/email/mail",()=>({sendExperienceReminderEmail:mail}));
const key="a".repeat(64), scheduledAt=Date.parse("2026-12-06T10:00:00+09:00");
const origin="https://misocacoffee.com", backend="https://fixture-worker.invalid";
const endpoint = origin+"/api/internal/experience-reminders";
const startsAt=Date.parse("2026-12-07T11:00:00+09:00");
const booking={
  action:"email",scheduledAt,stage:"day",startsAt,revision:1,contact:{realName:"架空",email:"sample@example.invalid"},
  form:issuePreparationToken(key,{kind:"gift",reservationRef:"gift-fixture",startsAt}),
};
function post(data:object, auth?:string) {
  const body=JSON.stringify(data);
  return POST(new Request(endpoint,{method:"POST",headers:{"content-type":"application/json",
    authorization:"Reminder "+(auth ?? createHmac("sha256",key).update("misoca:experience-reminders:v1\0"+body).digest("hex"))},body}));
}
beforeEach(()=>{
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(scheduledAt+15_000);
  vi.stubEnv("MISOCA_PURCHASE_SERVER_KEY",key);
  vi.stubEnv("MISOCA_PURCHASE_SITE_ORIGIN",origin);
  vi.stubEnv("MISOCA_PURCHASE_BACKEND_ORIGIN",backend);
  vi.stubEnv("VERCEL_ENV","production");
  mail.mockReset();
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();});

it("claims the exact stage before SMTP and refuses a repeated call",async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({answered:false})).mockResolvedValueOnce(new Response(null,{status:409}));
  vi.stubGlobal("fetch",fetcher);
  expect((await post(booking)).status).toBe(204);
  expect((await post(booking)).status).toBe(409);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[0][0].href).toBe(backend+"/api/internal/experience-reminder-receipts");
  expect(mail).toHaveBeenCalledTimes(1);
  expect(mail.mock.calls[0][1].text).toContain("まだこちらに届いていない");
});
it("does not claim or send for an invalid signature, other stage, or grace period",async()=>{
  const fetcher=vi.fn();
  vi.stubGlobal("fetch",fetcher);
  expect((await post(booking,"0".repeat(64))).status).toBe(403);
  expect((await post({...booking,stage:"week"})).status).toBe(400);
  vi.setSystemTime(scheduledAt+15*60_000);
  expect((await post(booking)).status).toBe(400);
  expect(fetcher).not.toHaveBeenCalled();
  expect(mail).not.toHaveBeenCalled();
});
