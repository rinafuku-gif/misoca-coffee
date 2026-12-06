import type { calendar_v3 } from "googleapis";
import { describe, expect, it, vi } from "vitest";
import { createGiftCalendar, giftCalendarTrial, listGiftAvailableSlots } from "../gift-calendar";
import * as sharedTime from "../shared-time-client";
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
  it("購入前と予約画面に、競合や試験予定を除いた日時だけを同じ基準で返す", async () => {
    const { calendar, events, patch } = fixture();
    events.push(
      { ...openSlot("booked", first.day), summary: "予約済み", description: "体験種別: プライベート焙煎体験" },
      { ...openSlot("trial", "2027-03-09"), extendedProperties: { private: { [giftCalendarTrial.property]: giftCalendarTrial.id } } },
      { ...openSlot("group", "2027-03-10"), summary: "予約可能｜グループ" },
      openSlot("past", "2027-02-27"),
    );
    const read = vi.fn(async () => events);
    expect(await listGiftAvailableSlots(read, date)).toEqual([second]);
    expect(read).toHaveBeenCalledWith("2027-03-01T00:00:00+09:00", "2027-05-01T00:00:00+09:00");
    expect(await calendar.available()).toEqual([second]);
    expect(patch).not.toHaveBeenCalled();
  });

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

  it("グループ先払い券は空のグループ枠だけを排他的に確保し、ペア枠と既存予約を残す", async () => {
    const {events,patch}=fixture();
    events.push(
      {...openSlot("open-group",first.day),summary:"予約可能｜グループ"},
      {...openSlot("existing-group",second.day),summary:"予約中｜2/6名",description:"【予約1】架空利用者 様（2名）"},
    );
    const state=new Map<string,string>();
    const action=vi.fn(async (command:string,slot:{eventId:string},id:string)=>{
      const key=slot.eventId+":"+id;
      if (command==="read") return state.get(key) ?? null;
      const next=command==="acquire" ? "held" : command;
      state.set(key,next);
      return next;
    });
    const mocked=vi.spyOn(sharedTime,"sharedTimeClient").mockReturnValue({action,blocked:async()=>false} as never);
    try {
      const group=createGiftCalendar({list:async()=>structuredClone(events),patch},()=>date,false,"group");
      expect(await group.available()).toEqual([first]);
      expect(await group.confirm({...booking,experience:"group",slot:second})).toBe("unavailable");
      expect(await group.confirm({...booking,experience:"group"})).toBe("confirmed");
      expect(action).toHaveBeenCalledWith("acquire",expect.objectContaining({eventId:"prepaid-open-group",kind:"group"}),booking.bookingId);
      expect(events.find(event=>event.id==="open-group")?.summary).toBe("満席｜グループ焙煎体験チケット");
      expect(events[0].summary).toBe("予約可能｜ペア・プライベート");
      expect(events.find(event=>event.id==="existing-group")?.summary).toBe("予約中｜2/6名");
      expect(await group.cancel({...booking,action:"cancel",experience:"group"})).toBe("canceled");
      expect(await group.available()).toEqual([first]);
    } finally {mocked.mockRestore();}
  });

  it("試験専用の2枠だけを確保・変更・取消し、通常経路と架空券以外を遮断する", async () => {
    const day = giftCalendarTrial.day;
    const make = (id: string, start: string) => ({
      ...openSlot(id, day), summary: giftCalendarTrial.title,
      start: { dateTime: day + "T" + start + ":00+09:00" },
      extendedProperties: { private: { [giftCalendarTrial.property]: giftCalendarTrial.id } },
    });
    const rows = [make("first","02:00"),make("second","04:00"),make("other","06:00")];
    const patch = vi.fn(async (id: string, etag: string, change: calendar_v3.Schema$Event) => {
      const row = rows.find(event => event.id === id)!;
      if (row.etag !== etag) throw Error("ETAG_CONFLICT");
      if (change.summary) row.summary = change.summary as typeof giftCalendarTrial.title;
      Object.assign(row.extendedProperties.private, change.extendedProperties?.private);
      row.etag += "-next";
    });
    const events = {list:async () => structuredClone(rows),patch};
    const now = () => Date.parse("2026-12-05T20:00:00+09:00");
    const trial = createGiftCalendar(events, now, true);
    const ordinary = createGiftCalendar(events, now);
    const input = { ...booking, bookingId:giftCalendarTrial.id, slot:{ day, start:"02:00" } };
    const next = { day, start:"04:00" };
    expect(await ordinary.available()).toEqual([]);
    expect(await trial.available()).toEqual([input.slot,next]);
    expect(await trial.confirm({...input,bookingId:"misoca-gift-real"})).toBe("unavailable");
    expect(await trial.confirm({...input,slot:{day,start:"06:00"}})).toBe("unavailable");
    expect(await trial.confirm(input)).toBe("confirmed");
    expect(await trial.confirm({...input,slot:next,previous:input.slot})).toBe("confirmed");
    expect(await trial.cancelTrial({...input,slot:next})).toBe("canceled");
    expect(await trial.cancelTrial({...input,slot:next})).toBe("canceled");
    expect(patch.mock.calls.map(call=>call[0])).toEqual(["first","second","first","second"]);
    expect(patch.mock.calls.every(call=>!call[2].attendees)).toBe(true);
    expect(rows.every(row=>row.summary===giftCalendarTrial.title)).toBe(true);
    expect(await trial.available()).toEqual([input.slot,next]);
  });

  it("取消の応答が失われても解除の印を読み戻し、同じ予定を二度更新しない", async () => {
    const { calendar, events, patch, loseAck } = fixture();
    expect(await calendar.confirm(booking)).toBe("confirmed");
    loseAck();
    expect(await calendar.cancel({ ...booking, action: "cancel" })).toBe("canceled");
    expect(await calendar.cancel({ ...booking, action: "cancel" })).toBe("canceled");
    expect(await calendar.cancel({ ...booking, action: "cancel", bookingId: "misoca-gift-other" })).toBe("unknown");
    expect(patch).toHaveBeenCalledTimes(2);
    expect(events[0].extendedProperties?.private?.existing).toBe("keep");
    expect(bookingState(events[0]).state).toBe("open");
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
