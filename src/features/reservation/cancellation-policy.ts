export const experienceCancellationPolicy =
  "ご予約日の2日前まで：無料／前日：料金の50%／当日・無断キャンセル：料金の100%";
export const experienceReschedulePolicy =
  "日程の変更は、ご予約日の2日前までなら1回無料です。前日以降はキャンセルと同じ扱いになります。";

const dayMillis = 86_400_000;
const japanOffset = 9 * 3_600_000;

export function experienceCancellationRate(reservedDay: string, at: number, noShow = false): 0 | 50 | 100 {
  const reserved = Date.parse(reservedDay + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reservedDay) || !Number.isFinite(reserved) ||
      new Date(reserved).toISOString().slice(0, 10) !== reservedDay || !Number.isFinite(at)) {
    throw new RangeError("INVALID_BOOKING_DATE");
  }
  const daysBefore = reserved / dayMillis - Math.floor((at + japanOffset) / dayMillis);
  return noShow || daysBefore <= 0 ? 100 : daysBefore === 1 ? 50 : 0;
}

export function experienceRefund(reservedDay: string, at: number, paidYen: number, noShow = false) {
  if (!Number.isSafeInteger(paidYen) || paidYen < 0) throw new RangeError("INVALID_BOOKING_AMOUNT");
  const rate = experienceCancellationRate(reservedDay, at, noShow);
  const refundYen = rate === 100 ? 0 : rate === 50 ? Math.floor(paidYen / 2) : paidYen;
  return { rate, refundYen };
}
