import { expect, it } from "vitest";
import { projectExperienceCalendar } from "./experience-calendar-read";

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
