import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issuePreparationToken } from "@/features/reservation/experience-preparation-link";

const calendarGet = vi.hoisted(() => vi.fn());
vi.mock("@/features/reservation/calendar-client", () => ({
  getCalendarClient: () => ({ events: { get: calendarGet } }),
  getCalendarId: () => "fixture-calendar",
}));

import { POST } from "./route";

const key = "de".repeat(32);
const site = "https://fixture.invalid";
const api = site + "/api/reservation/preparation";
const send = vi.fn();
const answers = {
  frequency: "daily", roastedBefore: false, note: "",
  preferences: { aroma: "citrus", acidity: "bright", body: "light", avoid: "none", drink: "black" },
};

beforeEach(() => {
  vi.stubEnv("MISOCA_PURCHASE_SITE_ORIGIN", site);
  vi.stubEnv("MISOCA_PURCHASE_BACKEND_ORIGIN", "https://worker.invalid");
  vi.stubEnv("MISOCA_PURCHASE_SERVER_KEY", key);
  vi.stubGlobal("fetch", send);
  send.mockReset();
  calendarGet.mockReset();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const call = (token: string, origin = site) => POST(new Request(api, {
  method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ token, answers }),
}));

it("sends validated gift responses only to the private Worker", async () => {
  send.mockResolvedValue(new Response(null, { status: 204 }));
  const token = issuePreparationToken(key, { kind: "gift", reservationRef: "gift", startsAt: Date.now()+60000 });
  expect((await call(token, "https://other.invalid")).status).toBe(403);
  expect((await call("x".repeat(90))).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
  const confirmed = await call(token);
  expect(confirmed.status).toBe(200);
  expect(await confirmed.json()).toMatchObject({ diagnosis: { key: "light" } });
  expect(String(send.mock.calls[0][0])).toBe("https://worker.invalid/api/internal/experience-preparation");
  expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({reservationRef:"gift"});
  expect(calendarGet).not.toHaveBeenCalled();
});

it("refuses direct answers when the booked party no longer exists", async () => {
  calendarGet.mockResolvedValue({data:{id:"old-event", status:"cancelled"}});
  const token = issuePreparationToken(key, {
    kind: "calendar", eventId: "old-event", reservationRef: "d1".repeat(32), startsAt: Date.now()+60000,
  });
  expect((await call(token)).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});

it("accepts the production site's same-origin requests when the previous host remains configured", async () => {
  vi.stubEnv("MISOCA_PURCHASE_SITE_ORIGIN","https://misoca-coffee.vercel.app");
  const response = await POST(new Request("https://misocacoffee.com/api/reservation/preparation", {
    method:"POST",headers:{origin:"https://misocacoffee.com","content-type":"application/json"},
    body:JSON.stringify({token:"x".repeat(90),answers}),
  }));
  expect(response.status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});
