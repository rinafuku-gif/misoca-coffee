import { z } from "zod";

export const roastBatchKey = "misoca-roast-batch-v1";
export const roastBatchHeader = "x-misoca-roast-batch";
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
});
const jst = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" });

export const roastBatchSchema = z.object({
  closesAt: z.number().int().nonnegative().max(Date.UTC(9999, 11, 30)),
  roastDate: date,
  shipDate: date,
}).strict().refine(({ closesAt, roastDate, shipDate }) => {
  const japaneseDate = jst.format(closesAt);
  return japaneseDate <= roastDate && roastDate <= shipDate;
});
export type RoastBatch = z.infer<typeof roastBatchSchema>;

export function parseRoastBatchForm(closes: unknown, roastDate: unknown, shipDate: unknown): RoastBatch | null {
  if (typeof closes !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(closes)) return null;
  const closesAt = Date.parse(closes + ":00+09:00");
  if (!Number.isFinite(closesAt) || new Date(closesAt + 9 * 3_600_000).toISOString().slice(0, 16) !== closes) return null;
  const parsed = roastBatchSchema.safeParse({ closesAt, roastDate, shipDate });
  return parsed.success ? parsed.data : null;
}

export function roastBatchOf(raw: unknown): RoastBatch | null {
  const parsed = roastBatchSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export const isBatchedBean = (skuId: string) => /^bn_[a-f0-9]{32}_300$/.test(skuId);
export const maxBeanGrams = 6000; // existing 300 g × 20 per SKU
export const beanGramsSchema = z.number().int().min(300).max(maxBeanGrams).multipleOf(100);

export function batchDateText(date: string) {
  return date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, year, month, day) => `${year}年${Number(month)}月${Number(day)}日`);
}

export function batchOrderName(roastDate: string) {
  return batchDateText(roastDate).replace(/^\d{4}年/, "") + "焙煎分";
}

export function batchClosesText(closesAt: number) {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(closesAt);
}
