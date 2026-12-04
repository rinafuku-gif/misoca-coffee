import { describe, expect, it } from "vitest";
import { bookingState } from "../calendar-slot-state";
import type { ExperienceType } from "../slot-management-contract";

const event = {
  start: { dateTime: "2026-12-05T09:00:00+09:00" },
  end: { dateTime: "2026-12-05T10:00:00+09:00" },
};

describe("reservation types written in calendar titles", () => {
  it.each<[string, ExperienceType]>([
    ["予約可能｜グループ", "グループ焙煎体験"],
    ["グループ｜予約可能", "グループ焙煎体験"],
    ["予約可能｜ペア", "プライベート焙煎体験"],
    ["ペア焙煎体験｜予約可能", "プライベート焙煎体験"],
    ["予約可能｜プライベート", "プライベート焙煎体験"],
    ["予約可能｜出張", "出張焙煎体験"],
    ["出張焙煎体験：予約可能", "出張焙煎体験"],
  ])("recognises an open slot titled %s", (summary, type) => {
    expect(bookingState({ ...event, summary })).toMatchObject({ type, state: "open" });
  });

  it("keeps booking and capacity when a group title starts with the type", () => {
    const description = "体験種別: グループ焙煎体験\n来店人数: 2名";
    expect(bookingState({ ...event, summary: "グループ｜予約中｜2/6名", description }))
      .toMatchObject({ type: "グループ焙煎体験", state: "booked", remaining: 4 });
    expect(bookingState({ ...event, summary: "グループ｜満席｜6/6名", description: "来店人数: 6名" }))
      .toMatchObject({ state: "full", remaining: 0 });
  });

  it("does not treat a type prefix alone as an open slot", () => {
    expect(bookingState({ ...event, summary: "出張焙煎体験｜準備" })).toMatchObject({ state: "review", available: false });
  });

  it("keeps a previously stopped slot stopped", () => {
    expect(bookingState({
      ...event, summary: "ペア｜予約可能", extendedProperties: { private: { misocaIntakeStoppedAt: "1796000000000" } },
    })).toMatchObject({ type: "プライベート焙煎体験", state: "stopped" });
  });
});
