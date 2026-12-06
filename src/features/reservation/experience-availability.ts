import { z } from "zod";
import { giftDateSchema } from "../shop/gift-ticket-contract";

const dayMs = 86_400_000;
const minuteMs = 60_000;
const minutes = z.number().int().min(0).max(1440);

const interval = z.object({ start: minutes, end: minutes }).strict()
  .refine(({ start, end }) => start < end);
export const unavailableRuleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("date"), day: giftDateSchema, hours: interval.optional() }).strict(),
  z.object({ kind: z.literal("weekly"), weekday: z.number().int().min(0).max(6), hours: interval.optional() }).strict(),
]);
type Closure = z.infer<typeof unavailableRuleSchema>;
export const availabilityOverrideSchema = z.object({
  day: giftDateSchema,
  hours: interval.optional(),
  mode: z.enum(["allow", "block"]),
}).strict();
type Override = z.infer<typeof availabilityOverrideSchema>;
export type AvailabilityInterval = { start: number; end: number };
export type PublishedExperienceSlot = AvailabilityInterval & { kind: "private" | "group" };

const overlaps = (a: AvailabilityInterval, b: AvailabilityInterval) => a.start < b.end && b.start < a.end;

export function dayAvailability(input: {
  day: string;
  at: number;
  published: PublishedExperienceSlot[];
  occupied: AvailabilityInterval[];
  closures: Closure[];
  calendarBusy?: AvailabilityInterval[];
  overrides?: Override[];
  requestStarts: readonly number[];
  durationMinutes: number;
}) {
  const day = giftDateSchema.parse(input.day);
  const startOfDay = Date.parse(day + "T00:00:00+09:00");
  const todayInJapan = Math.floor((input.at + 9 * 3_600_000) / dayMs);
  const withinLeadTime = Math.floor((startOfDay + 9 * 3_600_000) / dayMs) <= todayInJapan + 1;
  const weekday = new Date(Date.parse(day + "T00:00:00Z")).getUTCDay();
  const local = (start: number, end: number) => ({
    start: startOfDay + start * minuteMs, end: startOfDay + end * minuteMs,
  });
  const closures = input.closures.filter(rule => rule.kind === "date" ? rule.day === day : rule.weekday === weekday);
  const toPeriod = (rule: { hours?: AvailabilityInterval }) =>
    local(rule.hours?.start ?? 0, rule.hours?.end ?? dayMs / minuteMs);
  const google = input.calendarBusy ?? [];
  const manual = closures.map(toPeriod);
  const overrides = (input.overrides ?? []).filter(rule => rule.day === day);
  function subtract(rows: AvailabilityInterval[], opening: AvailabilityInterval) {
    return rows.flatMap(row => {
      if (!overlaps(row, opening)) return [row];
      return [
        ...(row.start < opening.start ? [{start:row.start,end:opening.start}] : []),
        ...(opening.end < row.end ? [{start:opening.end,end:row.end}] : []),
      ];
    });
  }

  let calendarBlocks = google;
  let manualBlocks = manual;
  for (const override of overrides) {
    const period = toPeriod(override);
    if (override.mode === "allow") {
      calendarBlocks = subtract(calendarBlocks, period);
      manualBlocks = subtract(manualBlocks, period);
    } else {
      manualBlocks = [...manualBlocks, period];
    }
  }
  const blocked = [...input.occupied, ...calendarBlocks, ...manualBlocks];
  const isOpen = (period: AvailabilityInterval) =>
    !withinLeadTime && period.start > input.at && period.start >= startOfDay && period.end <= startOfDay + dayMs &&
    period.start < period.end && !blocked.some(entry => overlaps(period, entry));

  const slots = input.published.filter(isOpen);
  const requests = input.requestStarts.filter(start => {
    const period = local(start, start + input.durationMinutes);
    return isOpen(period) && !slots.some(slot => overlaps(period, slot));
  });
  const wholeDay = local(0, 1440);
  const reasons = [
    ...(calendarBlocks.some(block => overlaps(block, wholeDay)) ? ["calendar" as const] : []),
    ...(manualBlocks.some(block => overlaps(block, wholeDay)) ? ["manual" as const] : []),
    ...(input.occupied.some(block => overlaps(block, wholeDay)) ? ["booking" as const] : []),
  ];
  return { day, reasons, status: slots.length ? "immediate" : requests.length ? "request" : "closed", slots, requests } as const;
}
