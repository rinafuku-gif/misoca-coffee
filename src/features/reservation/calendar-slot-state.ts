import type { calendar_v3 } from "googleapis";
import { GROUP_MAX_GUESTS } from "./group-reservation-constants";
import { experienceTypeSchema, type ExperienceType } from "./slot-management-contract";

const typeProperty = "misocaExperienceType";
export const stopProperty = "misocaIntakeStoppedAt";
export const sharedTimeStopProperty = "misocaSharedTimeStopped";
export const isSharedTimeStopped = (event: calendar_v3.Schema$Event) =>
  event.extendedProperties?.private?.[sharedTimeStopProperty] === "1";

const groupType: ExperienceType = "グループ焙煎体験";

export const calendarTitles: Record<ExperienceType, string> = {
  "プライベート焙煎体験": "予約可能｜ペア・プライベート",
  "グループ焙煎体験": "予約可能｜グループ",
  "出張焙煎体験": "予約可能｜出張",
};

export function slotTypeProperties(type: ExperienceType) {
  return { [typeProperty]: type };
}

export function checkoutStopTime(event: calendar_v3.Schema$Event) {
  const value = event.extendedProperties?.private?.[stopProperty];
  if (value === undefined) return null;
  return /^\d{13}$/.test(value) ? Number(value) : 0;
}

export function calcGroupBookedGuests(description: string): number {
  return description.split("\n").reduce((total, line) => {
    const match = /^来店人数:\s*(\d+)名/.exec(line);
    return total + (match ? Number(match[1]) : 0);
  }, 0);
}

const stateToken = /^(予約可能|予約中|予約済み|満席)(?=$|[｜|：:\s])/;
const leadingType = /^(グループ|ペア[・･]プライベート|ペア|プライベート|出張)(?:焙煎体験)?(?:\s*[｜|：:]\s*|\s+)/;

export function reservationTitleParts(title: string) {
  const raw = title.trim();
  const leading = leadingType.exec(raw);
  const statusText = leading ? raw.slice(leading[0].length) : raw;
  const status = stateToken.exec(statusText)?.[1];
  const detail = status ? statusText.slice(status.length).replace(/^[｜|：:\s]+/, "") : "";
  const type = leading?.[1] === "グループ" ? groupType : leading?.[1] === "出張"
    ? "出張焙煎体験" : leading ? "プライベート焙煎体験" : null;
  return { status, detail, type } as const;
}

export function classifyEventType(event: calendar_v3.Schema$Event): ExperienceType | null {
  const privateType = event.extendedProperties?.private?.[typeProperty];
  if (privateType !== undefined) {
    const parsed = experienceTypeSchema.safeParse(privateType);
    return parsed.success ? parsed.data : null;
  }
  const title = event.summary ?? "";
  const { status, detail, type: prefixType } = reservationTitleParts(title);
  const description = event.description ?? "";
  if (!status) return null;
  if (prefixType) return prefixType;
  if (status === "予約済み") {
    const reserved = /^体験種別:\s*(.+)$/m.exec(description);
    const parsed = experienceTypeSchema.safeParse(reserved?.[1]?.trim());
    return parsed.success ? parsed.data : null;
  }
  if (title.includes("グループ") || /^体験種別:\s*グループ焙煎体験\s*$/m.test(description)
      || (status === "予約中" || status === "満席") && /^\d+\/\d+名\s*$/.test(detail)) return groupType;
  if (title.includes("出張")) return "出張焙煎体験";
  if (title.includes("ペア") || title.includes("プライベート") || status === "予約可能") return "プライベート焙煎体験";
  return null;
}

export function bookingState(event: calendar_v3.Schema$Event) {
  const { status } = reservationTitleParts(event.summary ?? "");
  const bookableTitle = status === "予約可能" || status === "予約中" || status === "満席";
  const type = classifyEventType(event);
  const description = event.description ?? "";
  const size = calcGroupBookedGuests(description);
  const booked = /^(?:cancellationToken:|stripePaymentIntentId:|【予約者情報】|【予約\d+】)/m.test(description) || size > 0;
  const remaining = type === groupType ? Math.max(0, GROUP_MAX_GUESTS - size) : null;
  if (!type || !event.start?.dateTime || !event.end?.dateTime || (event.status && event.status !== "confirmed")) {
    return { type, state: "review", available: false, remaining: null } as const;
  }
  if (remaining === 0 || status === "満席") return { type, state: "full", available: false, remaining } as const;
  if (status === "予約済み") return { type, state: "booked", available: false, remaining } as const;
  if (remaining !== null && booked && bookableTitle && size > 0) {
    return { type, state: "booked", available: true, remaining } as const;
  }
  if (booked || status !== "予約可能" || event.attendees?.length) {
    return { type, state: "review", available: false, remaining } as const;
  }
  return { type, state: checkoutStopTime(event) === null && !isSharedTimeStopped(event) ? "open" : "stopped", available: true, remaining } as const;
}

export function calendarMonthBounds(year: number, month: number) {
  const start = `${year}-${String(month).padStart(2, "0")}-01T00:00:00+09:00`;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = String(month === 12 ? 1 : month + 1).padStart(2, "0");
  return { timeMin: start, timeMax: `${nextYear}-${nextMonth}-01T00:00:00+09:00` };
}

export function toDateString(dateTime: string) {
  return new Date(dateTime).toLocaleDateString("ja-JP", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
  }).replaceAll("/", "-");
}

export function toTimeString(dateTime: string) {
  return new Date(dateTime).toLocaleTimeString("ja-JP", {
    timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
}
