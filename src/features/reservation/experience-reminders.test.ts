import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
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

const databases: DatabaseSync[] = [];
afterEach(() => { for (const db of databases.splice(0)) db.close(); });

function fixture(kind: Booking["kind"], linked: boolean) {
  let now = week;
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec("CREATE TABLE bookings (id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE notices (key TEXT PRIMARY KEY, outcome TEXT NOT NULL)");
  const read = () => JSON.parse(String(db.prepare("SELECT body FROM bookings WHERE id='booking'").get()?.body)) as Booking;
  const write = (booking: Booking) => db.prepare("INSERT OR REPLACE INTO bookings(id, body) VALUES (?, ?)").run(booking.id, JSON.stringify(booking));
  write({ id: "booking", kind, state: "confirmed", revision: 1, startsAt,
    changedAt: week - 86400_000, contact: bookingContact(input, linked ? identity : null) });
  const tx: Tx = {
    readBooking: async () => read(),
    readOutcome: async key => db.prepare("SELECT outcome FROM notices WHERE key=?").get(key)?.outcome as StoredOutcome | undefined ?? null,
    writeOutcome: async (key, outcome) => { db.prepare("INSERT OR REPLACE INTO notices (key, outcome) VALUES (?, ?)").run(key, outcome); },
  };
  let tail: Promise<unknown> = Promise.resolve();
  const line = vi.fn<Ports["line"]>().mockResolvedValue("accepted");
  const email = vi.fn<Ports["email"]>().mockResolvedValue("accepted");
  const run = createExperienceReminderJob({
    now: () => now,
    transaction(_id, fn) {
      const execution = tail.then(async () => {
        db.exec("BEGIN IMMEDIATE");
        try {
          const result = await fn(tx);
          db.exec("COMMIT");
          return result;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      });
      tail = execution.catch(() => {});
      return execution;
    },
    line,
    email,
  });
  return { line, email, run: () => run("booking"), now: (value: number) => { now = value; },
    read, update: (delta: Partial<Booking>) => write({ ...read(), ...delta }) };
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
