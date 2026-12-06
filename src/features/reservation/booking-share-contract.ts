import { z } from "zod";

export const bookingSlotIdSchema = z.string().regex(/^[\w-]{5,512}$/);
export const bookingRefSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const bookingListSchema = z.object({
  bookings: z.array(z.object({
    ref: bookingRefSchema,
    name: z.string().min(1).max(120),
    maskedEmail: z.string().max(260),
    lineDisplayName:z.string().min(1).max(120).optional(),
    guests: z.number().int().positive(),
    cancellationQuote:z.object({rate:z.union([z.literal(0),z.literal(50),z.literal(100)]),refundYen:z.number().int().nonnegative().nullable()}).optional(),
  }).strict()).max(12),
}).strict();
export type ShareBooking = z.infer<typeof bookingListSchema>["bookings"][number];

export type ReservationRoastState = {
  selection: { roastId: string; roastName: string; roastedAt: number; beanLabel: string; expiresAt: number | null; shareId: string | null } | null;
};

const japanTime = new Intl.DateTimeFormat("ja-JP", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Tokyo" });
export function bookingShareMessage(name: string, url: string, expiresAt: number) {
  return `${name} 様

三十日珈琲の焙煎体験にご参加いただき、ありがとうございました。
当日の焙煎記録をお送りします。豆の温度がどう変わっていったか、グラフで振り返れます。

${url}

${japanTime.format(expiresAt)}（日本時間）まで、ログインなしでご覧いただけます。

三十日珈琲 Shared Roasting`;
}
