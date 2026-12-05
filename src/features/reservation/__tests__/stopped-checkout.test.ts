import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const fake = vi.hoisted(() => ({
  read: vi.fn(),
  book: vi.fn(),
  retrieve: vi.fn(),
  notify: vi.fn(),
  save: vi.fn(),
  after: vi.fn(),
  stopped: class extends Error {},
}));
vi.mock("next/server", async importOriginal => ({
  ...await importOriginal<typeof import("next/server")>(), after: fake.after,
}));
vi.mock("@/features/reservation/google-calendar", () => ({
  isSlotAvailable: fake.read,
  bookSlot: fake.book,
  getSlotDateTime: async () => ({}),
  getGroupRemainingCapacity: async () => 4,
  IntakeStopped: fake.stopped,
  ReservationSlotConflict: class extends Error {},
}));
vi.mock("@/shared/payments/stripe", () => ({ getStripe: () => ({ checkout: { sessions: { retrieve: fake.retrieve } } }) }));
vi.mock("@/shared/email/mail", () => ({ sendReservationConfirmation: fake.notify, sendReservationNotification: fake.notify }));
vi.mock("@/features/reservation/notion", () => ({ saveReservation: fake.save }));

import { POST } from "@/app/api/reservation/route";

const startedAt = 1796000000000;
const stopAt = startedAt + 1200;
const input = {
  eventId: "fixturepair",
  experienceType: "プライベート焙煎体験",
  email: "fixture@example.invalid",
  name: "架空の名前", nameKana: "カクウ", birthDate: "2000-01-01", phone: "00000000000",
  address: "検証", transportation: "徒歩", howFound: "検証", roastingExperience: "なし",
  favoriteCoffee: "なし", numberOfGuests: 2, coffeeDrinkingFrequency: "毎日",
  stripeCheckoutSessionId: "cs_test_fixtureSession",
  paymentIntentId: "pi_fixture", cancellationToken: "fixtureOnly",
};
const session = {
  mode: "payment", payment_status: "paid", payment_intent: input.paymentIntentId, created: (startedAt + 2000) / 1000,
  metadata: {
    eventId: input.eventId, experienceType: input.experienceType, email: input.email,
    cancellationToken: input.cancellationToken, numberOfGuests: String(input.numberOfGuests), reservationStartedAt: String(startedAt),
  },
};
function send(body = input) {
  return POST(new NextRequest("https://fixture.invalid/api/reservation", { method: "POST", body: JSON.stringify(body) }));
}

it("試験枠のIDでは通常予約・決済確認・メールを実行しない", async () => {
  vi.resetAllMocks();
  expect((await send({...input,eventId:"a2026122802"})).status).toBe(404);
  expect(fake.read).not.toHaveBeenCalled();
  expect(fake.book).not.toHaveBeenCalled();
  expect(fake.retrieve).not.toHaveBeenCalled();
  expect(fake.notify).not.toHaveBeenCalled();
});

beforeEach(() => {
  vi.resetAllMocks();
  fake.read.mockImplementation(async (_id, options) => {
    if (!await options.allowStopped(stopAt)) throw new fake.stopped();
    return true;
  });
  fake.retrieve.mockResolvedValue(session);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("finishing a checkout after intake stops", () => {
  it("finishes a verified paid checkout begun before intake stopped", async () => {
    expect((await send()).status).toBe(201);
    expect(fake.book).toHaveBeenCalledTimes(1);
    const verify = fake.book.mock.calls[0][2];
    expect(await verify(stopAt)).toBe(true);
    expect(fake.retrieve).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ...session, payment_status: "unpaid" },
    { ...session, payment_intent: "pi_other" },
    { ...session, metadata: { ...session.metadata, cancellationToken: "other" } },
    { ...session, metadata: { ...session.metadata, eventId: "other" } },
    { ...session, metadata: { ...session.metadata, reservationStartedAt: String(stopAt + 1) } },
  ])("rejects unverified or late checkout data without writing", async payment => {
    fake.retrieve.mockResolvedValue(payment);
    expect((await send()).status).toBe(410);
    expect(fake.book).not.toHaveBeenCalled();
    expect(fake.notify).not.toHaveBeenCalled();
    expect(fake.save).not.toHaveBeenCalled();
  });

  it("leaves the ordinary open-slot path independent of the stop check", async () => {
    fake.read.mockResolvedValue(true);
    expect((await send()).status).toBe(201);
    expect(fake.retrieve).not.toHaveBeenCalled();
  });
});

describe("LINE予約の成立集計", () => {
  const reportingInput = { ...input, reportLineBooking: true, stripeCheckoutSessionId: "cs_live_fixtureSession" };
  const paid = { ...session, livemode: true, metadata: { ...session.metadata, lineCampaign: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" } };
  beforeEach(() => {
    vi.stubEnv("MISOCA_LINE_BOOKING_TOKEN", "a".repeat(64));
    fake.read.mockResolvedValue(true);
    fake.retrieve.mockResolvedValue(paid);
  });

  it("カレンダー登録後にだけ集計する。決済情報・連絡先・取消トークンは渡さない", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null,{status:503}))
      .mockResolvedValueOnce(new Response(null,{status:204}));
    vi.stubGlobal("fetch", fetch);
    expect((await send(reportingInput)).status).toBe(201);
    expect(fake.book.mock.invocationCallOrder[0]).toBeLessThan(fake.after.mock.invocationCallOrder[0]);
    await fake.after.mock.calls[0][0]();
    expect(fake.retrieve).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({source:paid.metadata.lineCampaign,booking:expect.stringMatching(/^[a-f0-9]{64}$/)});
    for (const privateValue of [reportingInput.email, reportingInput.stripeCheckoutSessionId, reportingInput.cancellationToken]) {
      expect(fetch.mock.calls[0][1].body).not.toContain(privateValue);
    }
  });
  it.each([
    { ...paid, payment_status: "unpaid" },
    { ...paid, livemode: false },
    { ...paid, metadata: { ...paid.metadata, eventId:"another-booking" } },
    { ...paid, metadata: { ...paid.metadata, lineCampaign:"" } },
  ])("未決済、テスト、別予約、参照元なしのいずれも集計しない", async (stripeResult) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    fake.retrieve.mockResolvedValue(stripeResult);
    await send(reportingInput);
    await fake.after.mock.calls[0][0]();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("満席またはカレンダー書き込み失敗は集計しない", async () => {
    fake.read.mockResolvedValueOnce(false);
    expect((await send(reportingInput)).status).toBe(409);
    fake.book.mockRejectedValueOnce(new Error("calendar-write-failed"));
    expect((await send(reportingInput)).status).toBe(500);
    expect(fake.after).not.toHaveBeenCalled();
  });
});
