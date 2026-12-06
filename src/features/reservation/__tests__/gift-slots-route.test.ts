import { afterEach, describe, expect, it, vi } from "vitest";

const list = vi.hoisted(() => vi.fn());
vi.mock("../calendar-client", () => ({
  getCalendarClient: () => ({ events: { list } }),
  getCalendarId: () => "fixture-calendar",
}));
import { GET } from "@/app/api/calendar/gift-slots/route";

afterEach(() => { vi.useRealTimers(); list.mockReset(); });

describe("購入前のギフト空き枠", () => {
  it("Google Calendarの予定から日時だけを返す", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T12:00:00+09:00"));
    list.mockResolvedValue({ data: { items: [{
      id: "private-event", etag: "fixture", summary: "予約可能｜プライベート", description: "非公開メモ",
      start: { dateTime: "2026-12-28T10:00:00+09:00" },
      end: { dateTime: "2026-12-28T11:30:00+09:00" },
    }] } });
    const response = await GET(new Request("https://example.invalid/api/calendar/gift-slots"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ slots: [{ day: "2026-12-28", start: "10:00" }] });
    expect(list).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      calendarId: "fixture-calendar", timeMin: "2026-12-01T00:00:00+09:00", timeMax: "2027-02-01T00:00:00+09:00",
    }), expect.anything());
  });

  it("グループの空き一覧にはプライベートの枠を含めない", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T12:00:00+09:00"));
    const event = (id: string, summary: string, start: string, end: string) => ({
      id, etag:"fixture", summary, description:"非公開メモ",
      start:{dateTime:`2026-12-28T${start}:00+09:00`},
      end:{dateTime:`2026-12-28T${end}:00+09:00`},
    });
    list.mockResolvedValue({data:{items:[
      event("private-event","予約可能｜プライベート","10:00","11:30"),
      event("group-event","予約可能｜グループ焙煎体験","13:00","14:30"),
    ]}});
    const response = await GET(new Request("https://example.invalid/api/calendar/gift-slots?experience=group"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({slots:[{day:"2026-12-28",start:"13:00"}]});
  });

  it("0件と読み取り失敗を区別する", async () => {
    list.mockResolvedValueOnce({ data: { items: [] } }).mockResolvedValueOnce({ data: { nextPageToken: "fixture" } });
    expect(await (await GET(new Request("https://example.invalid/api/calendar/gift-slots"))).json()).toEqual({ slots: [] });
    const error = await GET(new Request("https://example.invalid/api/calendar/gift-slots"));
    expect(error.status).toBe(503);
    expect(error.headers.get("cache-control")).toBe("no-store");
  });
});
