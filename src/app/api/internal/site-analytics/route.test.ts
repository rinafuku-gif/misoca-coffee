import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const key="ab".repeat(32);
const endpoint="https://fixture.invalid/api/internal/site-analytics";
const value={from:"2026-11-29",to:"2026-12-05",group:"overview",at:Date.parse("2026-12-06T00:00:00Z")};
const proof=createHmac("sha256",key).update(JSON.stringify([
  "misoca:site-analytics:v1",value.at,value.from,value.to,value.group,
])).digest("hex");

afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();});

it("authenticates the exact report scope before exchanging the production assertion",async()=>{
  vi.stubEnv("MISOCA_PURCHASE_SERVER_KEY",key);
  vi.stubEnv("VERCEL_ENV","production");
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(value.at);
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({access_token:"fixture.exchange"}))
    .mockResolvedValueOnce(Response.json({accessToken:"fixture.analytics"}))
    .mockResolvedValueOnce(Response.json({rows:[{metricValues:[{value:"45"},{value:"31"}]}]}));
  vi.stubGlobal("fetch",fetcher);
  const post=(data:object)=>POST(new Request(endpoint,{method:"POST",
    headers:{"content-type":"application/json","x-vercel-oidc-token":"fixture.oidc"},body:JSON.stringify(data)}));
  expect((await post({...value,proof,group:"city"})).status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
  const response=await post({...value,proof});
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({state:"connected",rows:[{dimension:"全体",sessions:45,users:31}]});
  expect(fetcher.mock.calls.map(([url])=>new URL(url).hostname)).toEqual([
    "sts.googleapis.com","iamcredentials.googleapis.com","analyticsdata.googleapis.com",
  ]);
});
