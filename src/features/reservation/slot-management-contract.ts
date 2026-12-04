import { z } from "zod";

export const experienceLabels = {
  "プライベート焙煎体験": "ペア（プライベート）",
  "グループ焙煎体験": "グループ",
  "出張焙煎体験": "出張",
} as const;
export const experienceTypeSchema = z.enum(["プライベート焙煎体験", "グループ焙煎体験", "出張焙煎体験"]);
export type ExperienceType = z.infer<typeof experienceTypeSchema>;
export const bookingStates = {
  open: "受付中",
  booked: "予約あり",
  full: "満席",
  stopped: "受付停止",
  review: "要確認",
} as const;

const calendarDay = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine(date => {
  const time = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date);
});
const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const monthSchema = z.string().regex(/^20\d{2}-(?:0[1-9]|1[0-2])$/);
const eventId = z.string().regex(/^[\w-]{5,1024}$/);
const eventVersion = z.string().min(1).max(128).regex(/^"[A-Za-z0-9+/_=-]+"$/);

export const createSlotSchema = z.object({
  day: calendarDay,
  start: clockTime,
  end: clockTime,
  type: experienceTypeSchema,
}).strict().refine(slot => slot.start < slot.end);
export type CreateSlot = z.infer<typeof createSlotSchema>;

export const stopSlotSchema = z.object({ id: eventId, version: eventVersion }).strict();
export const adminSlotSchema = z.object({
  id: eventId,
  day: calendarDay,
  start: clockTime,
  end: clockTime,
  type: experienceTypeSchema.nullable(),
  status: z.enum(["open", "booked", "full", "stopped", "review"]),
  remaining: z.number().int().nonnegative().nullable(),
  stopVersion: eventVersion.nullable(),
}).strict();
export type AdminSlot = z.infer<typeof adminSlotSchema>;
export const slotListSchema = z.object({ slots: z.array(adminSlotSchema) }).strict();
export const slotResultSchema = z.object({ slot: adminSlotSchema }).strict();

export const reservationAdminPath = "/_emdash/api/misoca-reservation-slots";
export const reservationBridgePath = "/api/internal/reservation-slots";
