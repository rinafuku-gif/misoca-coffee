import { expect, it, vi } from "vitest";
import { projectExperienceCalendar, readExperienceCalendar } from "./experience-calendar-read";

it("projects published placeholders, booked times and private event hours without event details", () => {
  const project = projectExperienceCalendar([
    { summary:"予約可能｜グループ", start:{dateTime:"2026-12-13T10:00:00+09:00"}, end:{dateTime:"2026-12-13T12:00:00+09:00"} },
    { summary:"満席｜グループ焙煎体験チケット", start:{dateTime:"2026-12-13T13:00:00+09:00"}, end:{dateTime:"2026-12-13T15:00:00+09:00"} },
    { summary:"架空の非公開予定", description:"架空の予定詳細", start:{date:"2026-12-14"},end:{date:"2026-12-15"} },
  ]);
  expect(project).toEqual({
    published:[{kind:"group",start:Date.parse("2026-12-13T10:00:00+09:00"),end:Date.parse("2026-12-13T12:00:00+09:00")}],
    occupied:[{start:Date.parse("2026-12-13T13:00:00+09:00"),end:Date.parse("2026-12-13T15:00:00+09:00")}],
    calendarBusy:[{start:Date.parse("2026-12-14T00:00:00+09:00"),end:Date.parse("2026-12-15T00:00:00+09:00")}],
  });
});

const { list, query } = vi.hoisted(() => ({ list: vi.fn(), query: vi.fn() }));
vi.mock("./calendar-client", () => ({
  getCalendarId: () => "booking-calendar",
  getCalendarClient: () => ({ events: { list } }),
  getCalendarFreeBusyClient: () => ({ freebusy: { query } }),
}));

it("adds only the venue's busy intervals and keeps published times", async () => {
  const start = "2026-12-13T10:00:00+09:00";
  const end = "2026-12-13T12:00:00+09:00";
  list.mockResolvedValue({ data: { items: [{ summary: "予約可能｜グループ", start: { dateTime: start }, end: { dateTime: end } }] } });
  query.mockResolvedValueOnce({ data: { calendars: { "misocacoffee@gmail.com": {
    busy: [{ start, end, summary: "非公開" }],
  } } } });
  const shared = await readExperienceCalendar(2026, 12);
  expect(shared.calendarBusy).toEqual([{ start: Date.parse(start), end: Date.parse(end) }]);
  expect(query).toHaveBeenLastCalledWith({
    requestBody: {
      timeMin: "2026-12-01T00:00:00+09:00", timeMax: "2027-01-01T00:00:00+09:00",
      timeZone: "Asia/Tokyo", items: [{ id: "misocacoffee@gmail.com" }],
    },
  }, expect.objectContaining({ retry: false }));

  query.mockResolvedValueOnce({ data: { calendars: { "misocacoffee@gmail.com": { errors: [{ reason: "notFound" }] } } } });
  const unshared = await readExperienceCalendar(2026, 12);
  expect(unshared).toEqual({ ...shared, calendarBusy: [] });
  query.mockRejectedValueOnce(new Error("unavailable"));
  await expect(readExperienceCalendar(2026, 12)).resolves.toEqual(unshared);
});
