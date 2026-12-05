import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { calendar_v3 } from "googleapis";
import { POST as reserve } from "@/app/api/reservation/route";
import { POST as cancel } from "@/app/api/reservation/cancel/route";

const mock = vi.hoisted(() => ({ get: vi.fn(), list: vi.fn(), patch: vi.fn(), action: vi.fn(),
  bookingMail: vi.fn(), cancellationMail: vi.fn(), save: vi.fn() }));
vi.mock("../calendar-client", () => ({
  getCalendarClient: () => ({ events: { get: mock.get, list: mock.list, patch: mock.patch } }),
  getCalendarId: () => "fixture",
}));
vi.mock("../shared-time-client", () => ({ sharedTimeClient: () => ({ action: mock.action, blocked: async () => false }) }));
vi.mock("@/shared/email/mail", () => ({ sendReservationConfirmation: mock.bookingMail,
  sendReservationNotification: vi.fn(), sendCancellationConfirmation: mock.cancellationMail,
  sendCancellationNotification: vi.fn() }));
vi.mock("@/features/reservation/notion", () => ({ saveReservation: mock.save, cancelReservation: vi.fn() }));
vi.mock("@/shared/payments/stripe", () => ({ getStripe: () => { throw Error("Unexpected Stripe call"); } }));

afterEach(() => vi.unstubAllEnvs());
it("replays D1 confirmation and release through public POST without repeating calendar writes or mail", async () => {
  vi.stubEnv("MISOCA_ROAST_SHARED_TIME_MODE", "v1");
  const input = {
    eventId: "pair", cancellationToken: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    experienceType: "プライベート焙煎体験", name: "架空", email: "fixture@example.invalid",
    nameKana: "カクウ", birthDate: "2000-01-01", phone: "00000000000", address: "架空",
    transportation: "徒歩", howFound: "架空", roastingExperience: "なし", favoriteCoffee: "なし",
    numberOfGuests: 2, coffeeDrinkingFrequency: "毎日",
  };
  let event: calendar_v3.Schema$Event = { id: "pair", etag: "one", summary: "予約可能｜ペア・プライベート",
    start: { dateTime: "2026-12-13T10:00:00+09:00" }, end: { dateTime: "2026-12-13T12:00:00+09:00" } };
  mock.get.mockImplementation(async () => ({ data: structuredClone(event) }));
  mock.list.mockResolvedValue({ data: { items: [] } });
  mock.patch.mockImplementation(async ({ requestBody }) => {
    event = { ...event, ...requestBody, etag: "updated" };
  });
  let current: "held" | "confirmed" | "released" | null = null;
  const fail = new Set(["confirmed","released"]);
  mock.action.mockImplementation(async (action: string) => {
    if (action === "read") return current;
    if (action === "acquire") return current = "held";
    if (fail.delete(action)) throw Error("Injected D1 failure");
    return current = action as typeof current;
  });
  const send = (url: string, body: object) => new NextRequest(`https://fixture.invalid/api/reservation${url}`,
    { method: "POST", body: JSON.stringify(body) });

  expect((await reserve(send("", input))).status).toBe(503);
  expect((await reserve(send("", input))).status).toBe(201);
  expect(current).toBe("confirmed");
  expect(mock.patch).toHaveBeenCalledTimes(1);
  expect(mock.bookingMail).toHaveBeenCalledTimes(1);

  const cancellation = { eventId: input.eventId, cancellationToken: input.cancellationToken };
  expect((await cancel(send("/cancel", cancellation))).status).toBe(503);
  expect((await cancel(send("/cancel", cancellation))).status).toBe(200);
  expect(current).toBe("released");
  expect(mock.patch).toHaveBeenCalledTimes(2);
  expect(mock.cancellationMail).toHaveBeenCalledTimes(1);
});

it("allows only one overlapping ordinary and gift POST to update the calendar", async () => {
  vi.stubEnv("MISOCA_ROAST_SHARED_TIME_MODE", "v1");
  const key = "a9".repeat(32);
  vi.stubEnv("MISOCA_GIFT_CALENDAR_TOKEN", key);
  const day = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const at = (time: string) => ({ dateTime: `${day}T${time}:00+09:00` });
  const events = new Map<string, calendar_v3.Schema$Event>([
    ["private", { id: "private", etag: "pair-one", summary: "予約可能｜ペア・プライベート", start: at("10:00"), end: at("12:00") }],
    ["group", { id: "group", etag: "group-one", summary: "予約可能｜グループ", start: at("11:00"), end: at("13:00") }],
  ]);
  mock.patch.mockClear();
  mock.get.mockImplementation(async ({eventId}) => ({ data: structuredClone(events.get(eventId)) }));
  mock.list.mockImplementation(async () => ({ data: { items: structuredClone([...events.values()]) } }));
  mock.patch.mockImplementation(async ({eventId, requestBody}) => {
    events.set(eventId, { ...events.get(eventId), ...requestBody, etag: "updated" });
  });
  let winner = "";
  let claimState = "held";
  mock.action.mockImplementation(async (action: string, slot: {eventId:string}) => {
    if (action === "acquire") {
      if (winner) return "occupied";
      winner = slot.eventId;
      return "held";
    }
    if (slot.eventId !== winner) return null;
    if (action === "read") return claimState;
    return claimState = action;
  });
  const post = await import("@/app/api/internal/gift-calendar/route");
  const ordinary = { eventId: "group", cancellationToken: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    experienceType: "グループ焙煎体験", name: "架空", email: "fixture@example.invalid",
    nameKana: "カクウ", birthDate: "2000-01-01", phone: "00000000000", address: "架空",
    transportation: "徒歩", howFound: "架空", roastingExperience: "なし", favoriteCoffee: "なし",
    numberOfGuests: 2, coffeeDrinkingFrequency: "毎日" };
  const [group, gift] = await Promise.all([
    reserve(new NextRequest("https://fixture.invalid/api/reservation", {method:"POST",body:JSON.stringify(ordinary)})),
    post.POST(new Request("https://fixture.invalid/api/internal/gift-calendar", {
      method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json"},
      body:JSON.stringify({ action:"confirm", bookingId:"misoca-gift-fixture", slot:{day,start:"10:00"},guests:2,previous:null }),
    })),
  ]);
  const giftResult = await gift.json();
  expect([group.status === 201,giftResult.state === "confirmed"].filter(Boolean)).toHaveLength(1);
  expect(mock.patch).toHaveBeenCalledTimes(1);
  expect(claimState).toBe("confirmed");
});
