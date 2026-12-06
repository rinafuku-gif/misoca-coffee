import { expect, it } from "vitest";
import { dayAvailability } from "./experience-availability";

const day = "2026-12-13";
const at = Date.parse("2026-12-11T00:00:00+09:00");
const time = (time: string) => Date.parse(day + "T" + time + ":00+09:00");
const slot = { kind: "private" as const, start: time("10:00"), end: time("12:00") };
const dayWith = (overrides: Partial<Parameters<typeof dayAvailability>[0]> = {}) => dayAvailability({
  day, at, published:[slot], occupied:[], closures:[], requestStarts:[600,720,780], durationMinutes:90, ...overrides,
});

it("keeps published times and non-overlapping request times distinct", () => {
  expect(dayWith()).toMatchObject({status:"immediate",slots:[slot],requests:[720,780]});
});
it("blocks overlapping staff time without blocking the adjacent period", () => {
  expect(dayWith({occupied:[{start:time("10:30"),end:time("12:00")}]}))
    .toMatchObject({status:"request",slots:[],requests:[720,780]});
});
it("handles full-day recurrence and date-only closures", () => {
  expect(dayWith({closures:[{kind:"weekly",weekday:0}]}).status).toBe("closed");
  expect(dayWith({closures:[{kind:"date",day}]}).status).toBe("closed");
});
it("blocks only starts whose full duration overlaps the closure", () => {
  expect(dayWith({closures:[{kind:"date",day,hours:{start:780,end:900}}]}).requests).toEqual([]);
});

it("lets an auditable manual opening override calendar busy time while preserving occupied bookings", () => {
  const override = {day, hours:{start:600,end:720}, mode:"allow" as const};
  expect(dayWith({calendarBusy:[slot],overrides:[override]})).toMatchObject({
    status:"immediate",reasons:[],
  });
  expect(dayWith({calendarBusy:[slot],occupied:[slot],overrides:[override]})).toMatchObject({
    status:"request",reasons:["booking"],slots:[],
  });
});
it("uses the most recent manual override in overlapping hours", () => {
  expect(dayWith({overrides:[
    {day,mode:"allow"},{day,mode:"block",hours:{start:600,end:720}},
  ]})).toMatchObject({status:"request",reasons:["manual"],slots:[]});
});

it("closes today and tomorrow at the Japan date boundary, including published slots and overrides", () => {
  const overrides=[{day,mode:"allow" as const}];
  for (const now of ["2026-12-11T15:00:00Z","2026-12-12T15:00:00Z"]) {
    expect(dayWith({at:Date.parse(now),overrides})).toMatchObject({status:"closed",slots:[],requests:[]});
  }
  expect(dayWith({at:Date.parse("2026-12-11T14:59:59.999Z"),overrides}).status).toBe("immediate");
});
