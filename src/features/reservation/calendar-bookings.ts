import { bookingContact, dueExperienceReminder, experienceBookingContact, type ExperienceReminderBooking } from "./experience-reminders";
import { createHash } from "node:crypto";
import type { calendar_v3 } from "googleapis";
import { bookingState, reservationTitleParts, toDateString, toTimeString } from "./calendar-slot-state";
import { bookingListSchema } from "./booking-share-contract";
import { GROUP_MAX_GUESTS } from "./group-reservation-constants";

const fields = [
  "お名前", "フリガナ", "メールアドレス", "電話番号", "生年月日", "住所", "来店交通手段",
  "体験種別", "来店人数", "コーヒーを飲む頻度", "焙煎体験の有無", "好きなコーヒー", "きっかけ",
];
const tokenPattern = /^cancellationToken:([a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12})$/i;

function confirmedCalendarContacts(event: calendar_v3.Schema$Event) {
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
    const ref = directReservationRef(event.id, token);
    const paymentIntent = after.find(line => line.startsWith("stripePaymentIntentId:"))?.split(":")[1];
    bookings.push({ ref, name, email, guests, paymentIntent });
  }
  const count = new Set(bookings.map(booking => booking.ref)).size;
  if (count !== bookings.length || isGroup && detail !== `${bookings.reduce((sum, b) => sum + b.guests, 0)}/${GROUP_MAX_GUESTS}名`) return [];
  return bookings;
}

export function currentPreparationContact(event: calendar_v3.Schema$Event, ref: string, startsAt: number) {
  const { type } = bookingState(event);
  if ((type !== "プライベート焙煎体験" && type !== "グループ焙煎体験")
      || Date.parse(event.start?.dateTime ?? "") !== startsAt
      || event.extendedProperties?.private?.misocaRoastGiftBooking) return undefined;
  return confirmedCalendarContacts(event).find(booking => booking.ref === ref);
}

export function isCurrentPreparationReservation(event: calendar_v3.Schema$Event, ref: string, startsAt: number) {
  return currentPreparationContact(event, ref, startsAt) !== undefined;
}

export function directReservationRef(eventId: string, cancellationToken: string) {
  return createHash("sha256").update("misoca-booking-v1\0").update(eventId + "\0" + cancellationToken).digest("hex");
}
export const directLineProperty = (ref: string) => "misocaLine_" + ref.slice(0,36);

export function directCalendarLineProfile(event: calendar_v3.Schema$Event, ref: string) {
  const value = event.extendedProperties?.private?.[directLineProperty(ref)];
  if (!value) return null;
  try {
    const profile = JSON.parse(value);
    if (typeof profile.subject !== "string" || !/^U[a-f0-9]{32}$/i.test(profile.subject)
      || typeof profile.displayName !== "string" || !profile.displayName.trim() || profile.displayName.length > 120) return null;
    return {subject:profile.subject,displayName:profile.displayName,
      startsAt:typeof profile.startsAt==="number" ? profile.startsAt : null,
      confirmedAt:typeof profile.confirmedAt==="number" ? profile.confirmedAt : null};
  } catch { return null; }
}

export function calendarBookingPayments(event: calendar_v3.Schema$Event) {
  return new Map(confirmedCalendarContacts(event).map(({ref,paymentIntent}) => [ref,paymentIntent]));
}

export function calendarBookings(event: calendar_v3.Schema$Event) {
  const bookings = confirmedCalendarContacts(event).map(({ email, paymentIntent: _paymentIntent, ...person }) => {
    const line = directCalendarLineProfile(event,person.ref);
    return { ...person, maskedEmail: Array.from(email)[0] + "…@" + email.split("@")[1],
      ...(line && {lineDisplayName:line.displayName}) };
  });
  const result = bookingListSchema.safeParse({ bookings });
  return result.success ? result.data.bookings : [];
}


/** Only a count leaves the authenticated calendar bridge. Existing direct
 * bookings have no separate confirmation timestamp, so use the most recent
 * calendar update conservatively when deciding the one-week reminder. */
export function directCalendarReminderBookings(events: readonly calendar_v3.Schema$Event[]) {
  const bookings: (ExperienceReminderBooking & { calendarEventId: string })[] = [];
  const seen = new Set<string>();
  for (const event of events) {
    if (event.extendedProperties?.private?.misocaRoastGiftBooking) continue;
    const startsAt = Date.parse(event.start?.dateTime ?? "");
    const changedAt = Date.parse(event.updated ?? "");
    if (!Number.isFinite(startsAt) || !Number.isFinite(changedAt)) continue;
    for (const person of confirmedCalendarContacts(event)) {
      if (seen.has(person.ref)) continue;
      const contact = experienceBookingContact.safeParse({realName:person.name,email:person.email});
      if (!contact.success) continue;
      seen.add(person.ref);
      const profile=directCalendarLineProfile(event,person.ref);
      const line=profile && {subject:profile.subject,displayName:profile.displayName};
      bookings.push({id:person.ref,calendarEventId:event.id!,kind:"direct",state:"confirmed",revision:startsAt,startsAt,
        changedAt:profile?.startsAt===startsAt && profile.confirmedAt!==null ? profile.confirmedAt : changedAt,
        contact:bookingContact(contact.data,line)});
    }
  }
  return bookings;
}

export function previewDirectCalendarReminders(events: readonly calendar_v3.Schema$Event[], at: number) {
  return directCalendarReminderBookings(events).filter(booking => dueExperienceReminder(booking,at)).length;
}


// Server-side customer projection. Never return the cancellation token or LINE ID.
export function customerCalendarActivity(events: readonly calendar_v3.Schema$Event[]) {
  const rows = [];
  for (const event of events) {
    if (!event.start?.dateTime || event.extendedProperties?.private?.misocaRoastGiftBooking
        || event.extendedProperties?.private?.misocaGiftCalendarTrial) continue;
    const { type } = bookingState(event);
    if (type !== "プライベート焙煎体験" && type !== "グループ焙煎体験") continue;
    const happenedAt = Math.min(Date.parse(event.start.dateTime), Date.parse(event.updated ?? event.start.dateTime));
    if (!Number.isFinite(happenedAt)) continue;
    for (const person of confirmedCalendarContacts(event)) {
      const contact = experienceBookingContact.safeParse({realName:person.name,email:person.email});
      if (!contact.success) continue;
      const line = directCalendarLineProfile(event, person.ref);
      rows.push({recordId:person.ref,email:contact.data.email.toLowerCase(),name:contact.data.realName,
        happenedAt,kind:type === "グループ焙煎体験" ? "group_booking" : "direct_booking",
        state:"confirmed",day:toDateString(event.start.dateTime),start:toTimeString(event.start.dateTime),
        guests:person.guests,lineName:line?.displayName ?? null,lineLinked:line ? 1 : 0});
    }
  }
  return rows;
}

/** Finished, still-confirmed direct reservations are the Calendar attendance proxy. */
export function directCalendarAttendance(events: readonly calendar_v3.Schema$Event[], from: number, to: number) {
  return events.flatMap(event => {
    const { type } = bookingState(event);
    if ((type !== "プライベート焙煎体験" && type !== "グループ焙煎体験") ||
        event.extendedProperties?.private?.misocaRoastGiftBooking ||
        event.extendedProperties?.private?.misocaGiftCalendarTrial) return [];
    const attendedAt = Date.parse(event.end?.dateTime ?? "");
    if (!Number.isFinite(attendedAt) || attendedAt < from || attendedAt >= to) return [];
    return confirmedCalendarContacts(event).flatMap(person => {
      const contact = experienceBookingContact.safeParse({realName:person.name,email:person.email});
      return contact.success ? [{ email: contact.data.email.trim().toLowerCase(), attendedAt }] : [];
    });
  });
}
