import type { calendar_v3 } from "googleapis";
import { describe, expect, it, vi } from "vitest";
import { createGiftCalendar } from "../gift-calendar";
import { bookingState } from "../calendar-slot-state";

const first = { day: "2027-03-05", start: "10:00" };
const second = { day: "2027-03-07", start: "10:00" };
const booking = { action: "confirm" as const, bookingId: "misoca-gift-test", slot: first, guests: 2, previous: null };
const date = Date.parse("2027-03-01T00:00:00+09:00");
const openSlot = (id: string, day: string) => ({ id, etag: `"${id}"`, summary: "予約可能｜ペア・プライベート",
  start: { dateTime: `${day}T10:00:00+09:00` }, end: { dateTime: `${day}T11:30:00+09:00` },
  extendedProperties: { private: { existing: "keep" } },
});

function fixture() {
  const events: calendar_v3.Schema$Event[] = [openSlot("first", first.day), openSlot("second", second.day)];
  let uncertain = false;
  const patch = vi.fn(async (id: string, etag: string, data: calendar_v3.Schema$Event) => {
    const event = events.find(event => event.id === id)!;
    if (event.etag !== etag) throw Error("ETAG_CONFLICT");
    event.summary = data.summary;
    event.etag += "-updated";
    const keep = { ...event.extendedProperties?.private };
    for (const [key, value] of Object.entries(data.extendedProperties?.private ?? {})) {
      if (value === null) delete keep[key];
      else keep[key] = value;
    }
    event.extendedProperties = { private: keep };
    if (uncertain) throw Error("LOST_ACK");
  });
  const calendar = createGiftCalendar({ list: async () => structuredClone(events), patch }, () => date);
  return { calendar, patch, events, loseAck() { uncertain = true; }, restoreAck() { uncertain = false; } };
}

describe("焙煎体験ギフト券のカレンダー", () => {
  it("既存の枠をそのバージョンで確保し、通常の空き判定から外し、無関係な項目を維持する", async () => {
    const { calendar, patch, events } = fixture();
    expect(await calendar.available()).toEqual([first, second]);
    expect(await calendar.confirm(booking)).toBe("confirmed");
    expect(patch).toHaveBeenCalledWith("first", '"first"', expect.objectContaining({ summary: "予約済み｜焙煎体験ギフト券" }));
    expect(events[0].extendedProperties?.private?.existing).toBe("keep");
    expect(bookingState(events[0]).state).toBe("booked");
    expect(await calendar.available()).toEqual([second]);
    expect(await calendar.confirm({ ...booking, bookingId: "misoca-gift-other" })).toBe("unavailable");
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it("日程変更で新規枠を確かめてから古い枠を開ける", async () => {
    const { calendar, patch, events } = fixture();
    await calendar.confirm(booking);
    expect(await calendar.confirm({ ...booking, slot: second, previous: first })).toBe("confirmed");
    expect(patch.mock.calls.map(call => call[0])).toEqual(["first", "second", "first"]);
    expect(await calendar.available()).toEqual([first]);
    expect(events[0].extendedProperties?.private).toEqual({ existing: "keep" });
  });

  it("書込み結果が不明なら読取で照合し、重ねて書かない", async () => {
    const { calendar, patch, loseAck } = fixture();
    loseAck();
    expect(await calendar.confirm(booking)).toBe("unknown");
    expect(await calendar.observe({ ...booking, action: "observe" })).toBe("confirmed");
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it("空き枠がなければ書き込まず、重複日時のある枠も確定しない", async () => {
    const { calendar, patch, events } = fixture();
    events.push(openSlot("duplicate", first.day));
    expect(await calendar.confirm(booking)).toBe("unavailable");
    expect(await calendar.confirm({ ...booking, slot: { day: "2027-03-09", start: "10:00" } })).toBe("unavailable");
    expect(patch).not.toHaveBeenCalled();
  });

  it("変更先だけ保存されて応答が消えたときは、照合して古い枠だけを解放する", async () => {
    const { calendar, patch, events, loseAck, restoreAck } = fixture();
    await calendar.confirm(booking);
    const change = { ...booking, slot: second, previous: first };
    loseAck();
    expect(await calendar.confirm(change)).toBe("unknown");
    expect(await calendar.observe({ ...change, action: "observe" })).toBe("release_required");
    expect(patch.mock.calls.map(call => call[0])).toEqual(["first", "second"]);
    restoreAck();
    expect(await calendar.release({ ...change, action: "release" })).toBe("confirmed");
    expect(await calendar.release({ ...change, action: "release" })).toBe("confirmed");
    expect(patch.mock.calls.map(call => call[0])).toEqual(["first", "second", "first"]);
    expect(bookingState(events[0]).state).toBe("open");
    expect(bookingState(events[1]).state).toBe("booked");
  });
});
