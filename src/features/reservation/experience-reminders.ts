import { z } from "zod";
import { preparationReminderCopy } from "./experience-preparation-reminder";

const dayMs = 86_400_000;
const tokyo = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric",
  weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export const experiencePreparationForm = "https://forms.gle/KGa6wV745ykodkyT6";
export const roastPreferenceDiagnosis = "https://misocacoffee.com/shindan";

const name = z.string().trim().min(1).max(120).refine(value => !/[\r\n]/.test(value));
export const experienceBookingContact = z.object({
  realName: name,
  email: z.string().trim().max(254).pipe(z.email()),
}).strict();

const verifiedLineProfile = z.object({
  subject: z.string().regex(/^U[a-f0-9]{32}$/i),
  displayName: name,
}).strict();

type VerifiedLine = z.infer<typeof verifiedLineProfile>;
export type BookingContact = z.infer<typeof experienceBookingContact> & {
  line: VerifiedLine | null;
};

/** The LINE profile comes from the server verifier and the reservation is the
 * identity boundary. Email and display names never merge two customer records. */
export function bookingContact(input: unknown, verifiedLine: VerifiedLine | null): BookingContact {
  return { ...experienceBookingContact.parse(input), line: verifiedLine ? verifiedLineProfile.parse(verifiedLine) : null };
}

/** Validate contact and LINE proof before creating the reservation. The
 * adapter still authorizes the voucher or payment and confirms the slot. */
export async function confirmExperienceReservation<Result>(input: unknown, ports: {
  verifyLine(credential: string): Promise<VerifiedLine | null>;
  confirm(contact: BookingContact): Promise<Result>;
}): Promise<Result | null> {
  const payload = experienceBookingContact.extend({
    lineCredential: z.string().min(1).max(8192).optional(),
  }).safeParse(input);
  if (!payload.success) return null;
  const { lineCredential, ...contact } = payload.data;
  const line = lineCredential === undefined ? null : await ports.verifyLine(lineCredential);
  if (lineCredential !== undefined && !line) return null;
  return ports.confirm(bookingContact(contact, line));
}

export function operatorBookingContact(contact: BookingContact) {
  return { realName: contact.realName, email: contact.email, lineDisplayName: contact.line?.displayName ?? null };
}

type Stage = "week" | "day";
type Outcome = "accepted" | "rejected" | "unknown";
type Claim = "claimed" | Outcome;
export type ExperienceReminderBooking = {
  id: string;
  kind: "gift" | "direct";
  revision: number;
  state: "confirmed" | "changing" | "canceling" | "canceled" | "used";
  changedAt: number;
  startsAt: number;
  contact: BookingContact;
  preparation?: { url: string; answered: boolean };
};

function tokyoDayStart(at: number) {
  const shift = 9 * 3_600_000;
  return Math.floor((at + shift) / dayMs) * dayMs - shift;
}

export function dueExperienceReminder(booking: ExperienceReminderBooking, now: number): Stage | null {
  if (booking.state !== "confirmed" || now < booking.changedAt || now >= booking.startsAt) return null;
  const visitDay = tokyoDayStart(booking.startsAt);
  for (const [stage, days] of [["week", 7], ["day", 1]] as const) {
    const sendDay = visitDay - days * dayMs;
    const scheduled = sendDay + 10 * 3_600_000;
    if (now < scheduled || now >= sendDay + dayMs) continue;
    if (stage === "week" && booking.changedAt > scheduled) continue;
    return stage;
  }
  return null;
}

export function experienceReminderCopy(booking: ExperienceReminderBooking, stage: Stage) {
  const date = tokyo.format(booking.startsAt);
  if (booking.preparation) return preparationReminderCopy({
    name: booking.contact.realName, date, stage, preparation: booking.preparation,
  });
  const when = stage === "week" ? "1週間前" : "前日";
  const guidance = [
    "事前アンケートにご協力ください。",
    experiencePreparationForm,
    "よろしければ、焙煎の好み診断もお試しください。",
    roastPreferenceDiagnosis,
  ];
  return {
    line: ["三十日珈琲です。焙煎体験の" + when + "のご案内です。", "ご予約日時　" + date + "（日本時間）", "", ...guidance, "",
      "日程についてのご相談は、このLINEにご返信ください。当日お会いできるのを楽しみにしています。"].join("\n"),
    email: {
      subject: "【三十日珈琲】焙煎体験の" + when + "のご案内",
      text: [booking.contact.realName + " 様", "", "三十日珈琲です。焙煎体験をご予約いただきありがとうございます。",
        "ご予約日時　" + date + "（日本時間）", "", ...guidance, "",
        "日程についてのご相談は、このメールにご返信ください。当日お会いできるのを楽しみにしています。", "", "三十日珈琲"].join("\n"),
    },
  };
}

type ReminderTransaction = {
  readBooking(): Promise<ExperienceReminderBooking | null>;
  readOutcome(key: string): Promise<Claim | null>;
  writeOutcome(key: string, outcome: Claim): Promise<void>;
};
type ReminderPorts = {
  now(): number;
  // Booking changes and claims must serialize through the same reservation store.
  transaction<T>(bookingId: string, fn: (tx: ReminderTransaction) => Promise<T>): Promise<T>;
  // Only return unavailable if LINE could not accept delivery. Timeouts are unknown.
  line(subject: string, text: string, key: string): Promise<"accepted" | "unavailable" | "unknown">;
  email(address: string, message: { subject: string; text: string }, key: string): Promise<Outcome>;
};

export function createExperienceReminderJob(ports: ReminderPorts) {
  return async function sendReminder(bookingId: string): Promise<Outcome | "skipped"> {
    const initial = await ports.transaction(bookingId, async tx => {
      const booking = await tx.readBooking();
      if (!booking) return null;
      const stage = dueExperienceReminder(booking, ports.now());
      if (!stage) return null;
      const key = "experience:" + booking.kind + ":" + booking.id + ":" + booking.revision + ":" + stage;
      if (await tx.readOutcome(key)) return null;
      await tx.writeOutcome(key, "claimed");
      return { booking, stage, key };
    });
    if (!initial) return "skipped";
    const { booking, stage, key } = initial;
    const current = () => ports.transaction(bookingId, async tx => {
      const latest = await tx.readBooking();
      return latest?.revision === booking.revision && dueExperienceReminder(latest, ports.now()) === stage;
    });
    let outcome: Outcome;
    try {
      if (!await current()) return "skipped";
      const message = experienceReminderCopy(booking, stage);
      const line = booking.contact.line ? await ports.line(booking.contact.line.subject, message.line, key + ":line") : "unavailable";
      outcome = line === "unavailable"
        ? await current() ? await ports.email(booking.contact.email, message.email, key + ":email") : "rejected"
        : line;
    } catch {
      outcome = "unknown";
    }
    await ports.transaction(bookingId, tx => tx.writeOutcome(key, outcome));
    return outcome;
  };
}
