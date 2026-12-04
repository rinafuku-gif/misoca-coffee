import { createHmac } from "node:crypto";
import { reservationLineCampaign } from "./line-attribution";

const receiver = "https://misoca-management.misocacoffee.workers.dev/api/line/reservation-confirmed";

export function reservationLineReportingEnabled() {
  return /^[a-f0-9]{64}$/.test(process.env.MISOCA_LINE_BOOKING_TOKEN ?? "");
}

export async function recordConfirmedLineBooking(campaign: unknown, paidSessionId: string) {
  const key = process.env.MISOCA_LINE_BOOKING_TOKEN;
  const source = reservationLineCampaign(campaign);
  if (!key || !reservationLineReportingEnabled() || !source || !/^cs_live_[a-zA-Z0-9]{8,160}$/.test(paidSessionId)) return;
  const booking = createHmac("sha256", key).update("reservation\0" + paidSessionId).digest("hex");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(receiver, {
        method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(1800),
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ source, booking }),
      });
      if (response.status === 204) return;
      if (response.status < 500) break;
    } catch {
      // A missing aggregate does not affect the reservation. The same deduplication key is safe to retry.
    }
  }
  console.warn("[reservation] LINEの予約集計を受け付けられませんでした。");
}
