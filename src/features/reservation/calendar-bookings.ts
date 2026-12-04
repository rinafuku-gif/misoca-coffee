import { createHash } from "node:crypto";
import type { calendar_v3 } from "googleapis";
import { bookingState, reservationTitleParts } from "./calendar-slot-state";
import { bookingListSchema } from "./booking-share-contract";
import { GROUP_MAX_GUESTS } from "./group-reservation-constants";

const fields = [
  "お名前", "フリガナ", "メールアドレス", "電話番号", "生年月日", "住所", "来店交通手段",
  "体験種別", "来店人数", "コーヒーを飲む頻度", "焙煎体験の有無", "好きなコーヒー", "きっかけ",
];
const tokenPattern = /^cancellationToken:([a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12})$/i;

export function calendarBookings(event: calendar_v3.Schema$Event) {
  if (!event.id || event.status && event.status !== "confirmed") return [];
  const { type, state } = bookingState(event);
  if (!type || !["booked", "full"].includes(state)) return [];
  const { detail, status } = reservationTitleParts(event.summary ?? "");
  const isGroup = type === "グループ焙煎体験";
  if (isGroup ? !["予約中", "満席"].includes(status ?? "") : status !== "予約済み") return [];
  const blocks = (event.description ?? "").replaceAll("\r\n", "\n").trim().split(/^────────────$/m);
  if (isGroup && !blocks[0].trim().startsWith("【予約") && blocks.length > 1) blocks.shift();
  if (!isGroup && blocks.length !== 1) return [];
  const bookings = [];
  for (const block of blocks) {
    const [heading, ...lines] = block.trim().split("\n");
    if (!fields.every((label, i) => lines[i]?.startsWith(label + ": "))) return [];
    const [name, , email, , , , , bookedType, party] = fields.map((label, i) => lines[i].slice(label.length + 2).trim());
    if (bookedType !== type || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return [];
    const guests = Number(/^(\d+)名$/.exec(party)?.[1]);
    if (!Number.isSafeInteger(guests) || guests < 1) return [];
    if (isGroup
      ? !/^【予約\d+】/.test(heading) || heading.slice(heading.indexOf("】") + 1) !== `${name} 様（${guests}名）`
      : heading !== "【予約者情報】" || detail !== (type === "出張焙煎体験" ? name + "（出張準備含む）" : name)) return [];
    const tail = lines.slice(fields.length);
    const matchingTokens = tail.filter(line => tokenPattern.test(line));
    if (matchingTokens.length !== 1) return [];
    const index = tail.indexOf(matchingTokens[0]);
    const before = tail.slice(0, index);
    const after = tail.slice(index + 1);
    if (before.at(-1) !== "" || before.slice(0, -1).some(line =>
      type !== "出張焙煎体験" || !/^(?:出張先: |交通費: |片道距離: |※開始60分前〜終了30分後を準備・片付け時間として確保$)/.test(line)) ||
      after.some(line => !/^(?:stripePaymentIntentId:pi_[A-Za-z0-9]+|original(?:Start|End):[0-9T:+.Z-]+)$/.test(line))) return [];
    const token = tokenPattern.exec(matchingTokens[0])![1];
    const ref = createHash("sha256").update("misoca-booking-v1\0").update(event.id + "\0" + token).digest("hex");
    bookings.push({ ref, name, maskedEmail: Array.from(email)[0] + "…@" + email.split("@")[1], guests });
  }
  const count = new Set(bookings.map(booking => booking.ref)).size;
  if (count !== bookings.length || isGroup && detail !== `${bookings.reduce((sum, b) => sum + b.guests, 0)}/${GROUP_MAX_GUESTS}名`) return [];
  const result = bookingListSchema.safeParse({ bookings });
  return result.success ? result.data.bookings : [];
}
