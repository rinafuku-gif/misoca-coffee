import { describe, expect, it, vi } from "vitest";
import {
  bookingContact, confirmExperienceReservation, createExperienceReminderJob, dueExperienceReminder, experiencePreparationForm,
  operatorBookingContact, roastPreferenceDiagnosis,
} from "./experience-reminders";

const startsAt = Date.parse("2026-12-20T14:30:00+09:00");
const week = Date.parse("2026-12-13T10:00:00+09:00");
const day = Date.parse("2026-12-19T10:00:00+09:00");
const identity = { subject: "U" + "a".repeat(32), displayName: "予約用LINE名" };
const input = { realName: "架空 予約者", email: "visitor@example.invalid" };
type Ports = Parameters<typeof createExperienceReminderJob>[0];
type Tx = Parameters<Ports["transaction"]>[1] extends (tx: infer T) => Promise<unknown> ? T : never;
type Booking = NonNullable<Awaited<ReturnType<Tx["readBooking"]>>>;
type StoredOutcome = Parameters<Tx["writeOutcome"]>[1];

function fixture(kind: Booking["kind"], linked: boolean) {
  let now = week;
  let booking: Booking = { id: "booking", kind, state: "confirmed", revision: 1, startsAt,
    changedAt: week - 86400_000, contact: bookingContact(input, linked ? identity : null) };
  const outcomes = new Map<string, StoredOutcome>();
  const tx: Tx = {
    readBooking: async () => booking,
    readOutcome: async key => outcomes.get(key) ?? null,
    writeOutcome: async (key, outcome) => { outcomes.set(key, outcome); },
  };
  let tail: Promise<unknown> = Promise.resolve();
  const line = vi.fn<Ports["line"]>().mockResolvedValue("accepted");
  const email = vi.fn<Ports["email"]>().mockResolvedValue("accepted");
  const run = createExperienceReminderJob({
    now: () => now,
    transaction(_id, fn) {
      const execution = tail.then(() => fn(tx));
      tail = execution.catch(() => {});
      return execution;
    },
    line,
    email,
  });
  return { line, email, run: () => run("booking"), now: (value: number) => { now = value; },
    read: () => booking, update: (delta: Partial<Booking>) => { booking = { ...booking, ...delta }; } };
}

describe("焙煎体験の予約者とリマインド", () => {
  it("予約経路にかかわらず氏名・メールは必須で、LINE名とメールを別々に表示できる", () => {
    for (const profile of [null, identity]) {
      expect(() => bookingContact({ realName: input.realName }, profile)).toThrow();
      expect(() => bookingContact({ ...input, email: "invalid" }, profile)).toThrow();
      expect(() => bookingContact({ ...input, line: identity }, profile)).toThrow();
    }
    const output = operatorBookingContact(bookingContact(input, identity));
    expect(output).toEqual({ ...input, lineDisplayName: identity.displayName });
    expect(output).not.toHaveProperty("subject");
  });

  it("ギフトと直接の両方で連絡先と本人確認から管理表示・模擬送信まで通る", async () => {
    for (const kind of ["gift", "direct"] as const) {
      const f = fixture(kind, false);
      const verifyLine = vi.fn(async (credential: string) => credential === "valid-proof" ? identity : null);
      const confirm = vi.fn(async (contact: Booking["contact"]) => {
        f.update({ contact });
        return operatorBookingContact(contact);
      });
      const ports = { verifyLine, confirm };
      expect(await confirmExperienceReservation({ ...input, email: "", lineCredential: "valid-proof" }, ports)).toBeNull();
      expect(await confirmExperienceReservation({ ...input, lineCredential: "bad-proof" }, ports)).toBeNull();
      expect(confirm).not.toHaveBeenCalled();
      expect(await confirmExperienceReservation({ ...input, lineCredential: "valid-proof" }, ports))
        .toEqual({ ...input, lineDisplayName: identity.displayName });
      expect(await f.run()).toBe("accepted");
      expect(f.line).toHaveBeenCalledTimes(1);
    }
  });

  it("LINEで結んだギフト予約は1週間前と前日に各1通。同時起動でも1通", async () => {
    const f = fixture("gift", true);
    expect(await Promise.all([f.run(), f.run()])).toEqual(["accepted", "skipped"]);
    f.now(day);
    expect(await f.run()).toBe("accepted");
    expect(await f.run()).toBe("skipped");
    expect(f.line).toHaveBeenCalledTimes(2);
    expect(f.email).not.toHaveBeenCalled();
    for (const [, content] of f.line.mock.calls) {
      expect(content).toContain(experiencePreparationForm);
      expect(content).toContain(roastPreferenceDiagnosis);
    }
  });

  it("直前の直接予約は前日だけメールで送る", async () => {
    const f = fixture("direct", false);
    f.update({ changedAt: week + 1 });
    f.now(week + 2);
    expect(await f.run()).toBe("skipped");
    f.now(day);
    expect(await f.run()).toBe("accepted");
    expect(f.line).not.toHaveBeenCalled();
    expect(f.email).toHaveBeenCalledWith(input.email, expect.objectContaining({ subject: expect.stringContaining("前日") }), expect.any(String));
  });

  it("LINEが明示的に利用不可ならメール。送信結果が不明なら重複を避ける", async () => {
    const f = fixture("direct", true);
    f.line.mockResolvedValueOnce("unavailable").mockRejectedValueOnce(new Error("timeout"));
    expect(await f.run()).toBe("accepted");
    expect(await f.run()).toBe("skipped");
    f.now(day);
    expect(await f.run()).toBe("unknown");
    expect(await f.run()).toBe("skipped");
    expect(f.email).toHaveBeenCalledTimes(1);
  });

  it("変更中・取消中は見送る。再確定した日だけ再計算する", async () => {
    const f = fixture("gift", false);
    expect(await f.run()).toBe("accepted");
    f.now(day);
    f.update({ state: "changing" });
    expect(await f.run()).toBe("skipped");
    f.update({ state: "confirmed", revision: 2, changedAt: day, startsAt: startsAt + 86400_000 });
    expect(await f.run()).toBe("skipped");
    f.now(day + 86400_000);
    expect(dueExperienceReminder(f.read(), day + 86400_000)).toBe("day");
    f.update({ state: "canceling" });
    expect(await f.run()).toBe("skipped");
    f.update({ state: "canceled" });
    expect(await f.run()).toBe("skipped");
    expect(f.email).toHaveBeenCalledTimes(1);
  });

  it("LINEが利用不可になった直後に取消されたらメールを送らない", async () => {
    const f = fixture("gift", true);
    f.line.mockImplementationOnce(async () => {
      f.update({ state: "canceled" });
      return "unavailable";
    });
    expect(await f.run()).toBe("rejected");
    expect(f.email).not.toHaveBeenCalled();
  });
});

describe("直接予約のカレンダー確認", () => {
  it("成立済みの直接予約だけを数え、ギフト・取消・重複を除く", async () => {
    const { calendarBookings, directCalendarAttendance, directCalendarReminderBookings, previewDirectCalendarReminders } = await import("./calendar-bookings");
    const event = {
      id:"calendar-fixture", status:"confirmed", summary:"予約済み｜架空 予約者",
      updated:"2026-12-10T09:00:00+09:00",
      start:{dateTime:"2026-12-20T14:30:00+09:00"}, end:{dateTime:"2026-12-20T16:00:00+09:00"},
      description:[
        "【予約者情報】","お名前: 架空 予約者","フリガナ: カクウ","メールアドレス: visitor@example.invalid",
        "電話番号: 架空","生年月日: 架空","住所: 架空","来店交通手段: 架空","体験種別: プライベート焙煎体験",
        "来店人数: 2名","コーヒーを飲む頻度: 架空","焙煎体験の有無: 架空","好きなコーヒー: 架空","きっかけ: 架空",
        "","cancellationToken:123e4567-e89b-42d3-a456-426614174000",
      ].join("\n"),
    };
    expect(calendarBookings(event)[0]?.maskedEmail).toBe("v…@example.invalid");
    const gift = {...event,id:"fixture-gift",extendedProperties:{private:{misocaRoastGiftBooking:"fixture"}}};
    expect(previewDirectCalendarReminders([event,event,gift,{...event,id:"fixture-cancel",status:"cancelled"}],week)).toBe(1);
    const ended = Date.parse(event.end.dateTime);
    const attendance = {email:"visitor@example.invalid",attendedAt:ended};
    expect(directCalendarAttendance([event,gift,{...event,status:"cancelled"}],ended,ended+1)).toEqual([attendance]);
    expect(directCalendarAttendance([event],ended-1,ended)).toEqual([]);

    expect(previewDirectCalendarReminders([{...event,updated:"2026-12-15T10:00:00+09:00"}],week)).toBe(0);
    expect(previewDirectCalendarReminders([{...event,updated:"2026-12-15T10:00:00+09:00"}],day)).toBe(1);
    const { createDirectReservationLine } = await import("./direct-reservation-line");
    let current: typeof event & {etag:string; extendedProperties?:{private:Record<string,string>}}={...event,etag:"one"};
    let at=week, linkedWrites=0;
    const service=createDirectReservationLine({key:"a".repeat(64),now:()=>at,
      event:async()=>current, verify:async proof=>proof==="fixture-other" ? {...identity,subject:"U"+"b".repeat(32)} : identity,
      write:async (_id,etag,fields)=>{expect(etag).toBe(current.etag);linkedWrites++;current={...current,etag:"two",extendedProperties:{private:fields}};},
    });
    const token="123e4567-e89b-42d3-a456-426614174000";
    expect(await service.issue(event.id,"123e4567-e89b-42d3-a456-426614174001")).toBeNull();
    const challenge=await service.issue(event.id,token);
    expect(challenge).toBeTruthy();
    expect(challenge).not.toContain(token);
    expect(await service.claim(challenge!,"fixture-proof","fixture-access")).toBe(true);
    expect(await service.claim(challenge!,"fixture-proof","fixture-access")).toBe(true);
    expect(await service.claim(challenge!,"fixture-other","fixture-access")).toBe(false);
    expect(linkedWrites).toBe(1);
    expect(calendarBookings(current)[0]).toMatchObject({lineDisplayName:identity.displayName});
    expect(calendarBookings(current)[0]).not.toHaveProperty("subject");
    const [linkedBooking] = directCalendarReminderBookings([current]);
    const linkedRunner=fixture("direct",false);
    linkedRunner.update(linkedBooking);
    expect(await linkedRunner.run()).toBe("accepted");
    expect(linkedRunner.line).toHaveBeenCalledOnce();
    expect(linkedRunner.email).not.toHaveBeenCalled();
    at += 5*60_000;
    expect(await service.claim(challenge!,"fixture-proof","fixture-access")).toBe(false);
    const [fromCalendar] = directCalendarReminderBookings([event]);
    const f = fixture("direct",false);
    f.update(fromCalendar);
    expect(await f.run()).toBe("accepted");
    expect(await f.run()).toBe("skipped");
    expect(f.email).toHaveBeenCalledTimes(1);
    expect(f.email.mock.calls[0][0]).toBe("visitor@example.invalid");
  });
});

it("verifies direct LINE identity with a body-only ID token and matches the bearer profile", async () => {
  const { verifyDirectReservationLine } = await import("./direct-reservation-line");
  const idToken = "fixture.header.signature";
  const accessToken = "fixture-access-token";
  const subject = "U" + "a".repeat(32);
  for (const scenario of ["ok", "wrong-channel", "wrong-user", "expired", "not-friend"]) {
    const send = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      expect(url.search).toBe("");
      if (url.pathname === "/oauth2/v2.1/verify") {
        expect(init?.method).toBe("POST");
        expect(init?.body).toEqual(new URLSearchParams({ id_token: idToken, client_id: "2013008894" }));
        return Response.json({
          iss: "https://access.line.me", aud: scenario === "wrong-channel" ? "other" : "2013008894",
          exp: Math.floor(Date.now() / 1000) + (scenario === "expired" ? -1 : 60), sub: subject, name: "架空の名前",
        });
      }
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + accessToken);
      return Response.json(url.pathname === "/v2/profile"
        ? { userId: scenario === "wrong-user" ? "U" + "b".repeat(32) : subject }
        : { friendFlag: scenario !== "not-friend" });
    });
    expect(await verifyDirectReservationLine(idToken, accessToken, send))
      .toEqual(scenario === "ok" ? { subject, displayName: "架空の名前" } : null);
    expect(send).toHaveBeenCalledTimes(["wrong-channel", "expired"].includes(scenario) ? 1 : 3);
  }
});
