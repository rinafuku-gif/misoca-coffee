import { afterEach, expect, it, vi } from "vitest";
vi.mock("../experience-month-service",()=>({canAcceptExperienceTime:async()=>true}));
import { POST } from "@/app/api/internal/gift-calendar/route";
import { giftCalendarTrial } from "../gift-calendar";

const { list, patch, insert, remove } = vi.hoisted(() => ({ list: vi.fn(), patch: vi.fn(), insert: vi.fn(), remove: vi.fn() }));
vi.mock("@/features/reservation/calendar-client", () => ({
  getCalendarClient: () => ({ events: { list, patch, insert, delete: remove } }),
  getCalendarId: () => "fixture-calendar",
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("試験枠だけを招待・リマインダーなしで変更する", async () => {
  vi.stubEnv("MISOCA_GIFT_CALENDAR_TOKEN", "b".repeat(64));
  vi.stubEnv("MISOCA_GIFT_CALENDAR_TRIAL_TOKEN", "a".repeat(64));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T12:00:00Z"));
  const day = giftCalendarTrial.day;
  const event = {
    id: "fixture-slot", etag: '"fixture-etag"', summary: giftCalendarTrial.title,
    start: { dateTime: day + "T02:00:00+09:00" },
    end: { dateTime: day + "T03:30:00+09:00" },
    extendedProperties: { private: { [giftCalendarTrial.property]: giftCalendarTrial.id } },
  };
  list.mockImplementation(async () => ({ data: { items: [structuredClone(event)] } }));
  patch.mockImplementation(async ({ requestBody }) => {
    Object.assign(event.extendedProperties.private, requestBody.extendedProperties.private);
  });
  const booking = { action:"confirm",bookingId:giftCalendarTrial.id,guests:2,slot:{day,start:"02:00"},previous:null };
  const request = (body: object, caller = "a", extra = {}) => POST(new Request("https://fixture.example/api/internal/gift-calendar", {
    method:"POST",headers:{ authorization:"Bearer " + caller.repeat(64),"content-type":"application/json",...extra },
    body:JSON.stringify(body),
  }));
  expect((await request(booking,"c")).status).toBe(403);
  expect((await request(booking,"a",{origin:"https://fixture.example"})).status).toBe(403);
  expect(await (await request(booking,"b")).json()).toEqual({state:"unavailable"});
  expect(await (await request({...booking,slot:{day,start:"06:00"}})).json()).toEqual({state:"unavailable"});
  expect(await (await request({...booking,bookingId:"misoca-gift-other"})).json()).toEqual({state:"unavailable"});
  expect(patch).not.toHaveBeenCalled();
  expect(await (await request(booking)).json()).toEqual({state:"confirmed"});
  expect(patch).toHaveBeenCalledWith(expect.objectContaining({
    calendarId:"fixture-calendar", eventId:"fixture-slot", sendUpdates:"none",
    requestBody:expect.objectContaining({reminders:{useDefault:false,overrides:[]}}),
  }), expect.objectContaining({headers:{"If-Match":'"fixture-etag"'}}));
  expect(patch.mock.calls[0][0].requestBody).not.toHaveProperty("attendees");
  expect((await request({...booking,action:"cancel-trial"},"b")).status).toBe(403);
  expect(await (await request({...booking,action:"cancel-trial"})).json()).toEqual({state:"canceled"});
  expect(await (await request({...booking,action:"cancel-trial"})).json()).toEqual({state:"canceled"});
  expect(patch).toHaveBeenCalledTimes(2);
  expect(await (await request({action:"confirm-ordinary-trial",slot:booking.slot})).json()).toEqual({state:"confirmed"});
  expect(await (await request(booking)).json()).toEqual({state:"unavailable"});
  expect(patch).toHaveBeenCalledTimes(3);
  expect(await (await request({...booking,bookingId:giftCalendarTrial.ordinaryId,action:"cancel-trial"})).json()).toEqual({state:"canceled"});
  expect(await (await request(booking)).json()).toEqual({state:"confirmed"});
  expect(await (await request({action:"confirm-ordinary-trial",slot:booking.slot})).json()).toEqual({state:"unavailable"});
  expect(patch).toHaveBeenCalledTimes(5);

});


it("2枠だけを作り、無関係な予定を変えずに片付ける", async () => {
  vi.stubEnv("MISOCA_GIFT_CALENDAR_TRIAL_TOKEN", "a".repeat(64));
  type Event = { id: string; etag: string; start: { dateTime: string } };
  const rows = new Map<string, Event>();
  list.mockImplementation(async ({timeMin}) => ({data:{items:[...rows.values()].filter(row=>row.start.dateTime===timeMin)}}));
  insert.mockImplementation(async ({requestBody}) => {
    rows.set(requestBody.id,{...requestBody,etag:'"v1"'});
  });
  remove.mockImplementation(async ({eventId}) => { rows.delete(eventId); });
  const run = (action: string) => POST(new Request("https://fixture.example/api/internal/gift-calendar", {
    method:"POST",headers:{authorization:"Bearer " + "a".repeat(64),"content-type":"application/json"},
    body:JSON.stringify({action}),
  }));
  const conflict = {id:"existing",etag:"existing",start:{dateTime:giftCalendarTrial.day+"T04:00:00+09:00"}};
  rows.set(conflict.id,conflict);
  expect((await run("prepare-trial")).status).toBe(409);
  expect(insert).not.toHaveBeenCalled();
  rows.delete(conflict.id);
  expect(await (await run("prepare-trial")).json()).toEqual({changed:2});
  expect(await (await run("prepare-trial")).json()).toEqual({changed:0});
  for (const [inserted] of insert.mock.calls) {
    expect(inserted.sendUpdates).toBe("none");
    expect(inserted.requestBody).toMatchObject({
      summary:giftCalendarTrial.title,visibility:"private",reminders:{useDefault:false,overrides:[]},
    });
    expect(inserted.requestBody).not.toHaveProperty("attendees");
  }
  rows.set(conflict.id,conflict);
  expect(await (await run("cleanup-trial")).json()).toEqual({changed:2});
  expect(await (await run("cleanup-trial")).json()).toEqual({changed:0});
  expect([...rows.values()]).toEqual([conflict]);
  for (const [deleted,opts] of remove.mock.calls) {
    expect(deleted.sendUpdates).toBe("none");
    expect(opts.headers).toEqual({"If-Match":'"v1"'});
  }
});

it("requires both server proofs for customer data and sends no operational writes", async () => {
  const { createHmac } = await import("node:crypto");
  const purchaseKey = "e".repeat(64);
  vi.stubEnv("MISOCA_GIFT_CALENDAR_TOKEN", "b".repeat(64));
  vi.stubEnv("MISOCA_GIFT_CALENDAR_TRIAL_TOKEN", "a".repeat(64));
  vi.stubEnv("MISOCA_PURCHASE_SERVER_KEY", purchaseKey);
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date("2026-12-06T01:00:00Z"));
  const scope = {action:"history",email:"fixture@example.invalid"};
  const sign = (at:number, email:string) => createHmac("sha256",purchaseKey)
    .update(JSON.stringify(["misoca:customer-history:v2",at,"history",email])).digest("hex");
  const at = Date.now();
  const proof = sign(at, scope.email);
  const request = (key:string,value:string, email=scope.email, timestamp=at) => POST(new Request("https://fixture.example/api/internal/gift-calendar", {
    method:"POST",headers:{authorization:"Bearer "+key.repeat(64),"content-type":"application/json"},
    body:JSON.stringify({action:"customer-history",at:timestamp,scope:{...scope,email},proof:value}),
  }));
  expect((await request("a",proof)).status).toBe(403);
  expect((await request("b","f".repeat(64))).status).toBe(403);
  expect((await request("b",proof,"other@example.invalid")).status).toBe(403);
  expect((await request("b",sign(at-31_000,scope.email),scope.email,at-31_000)).status).toBe(403);
  expect(list).not.toHaveBeenCalled();
  const description = ["【予約者情報】","お名前: 架空","フリガナ: カクウ","メールアドレス: fixture@example.invalid",
    "電話番号: 00000000000","生年月日: 2000-01-01","住所: 架空","来店交通手段: 徒歩",
    "体験種別: プライベート焙煎体験","来店人数: 2名","コーヒーを飲む頻度: 毎日",
    "焙煎体験の有無: なし","好きなコーヒー: なし","きっかけ: 架空","",
    "cancellationToken:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"].join("\n");
  list.mockResolvedValue({data:{items:[{id:"fixture-booked",summary:"予約済み｜架空",description,
    updated:"2026-12-05T12:00:00Z",start:{dateTime:"2026-12-13T10:00:00+09:00"},end:{dateTime:"2026-12-13T12:00:00+09:00"}}]}});
  const result = await request("b",proof);
  expect(result.status).toBe(200);
  const body = await result.json();
  expect(body.rows).toMatchObject([{email:"fixture@example.invalid",kind:"direct_booking",guests:2}]);
  const other = await request("b",sign(at,"other@example.invalid"),"other@example.invalid");
  expect(await other.json()).toEqual({rows:[]});
  const json = JSON.stringify(body);
  expect(json).not.toContain("cancellationToken");
  expect(json).not.toContain("00000000000");
  expect(patch).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});
