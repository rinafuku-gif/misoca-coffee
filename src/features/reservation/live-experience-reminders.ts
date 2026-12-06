import { dueExperienceReminder, experienceReminderCopy, type ExperienceReminderBooking } from "./experience-reminders";

type ReminderStage = NonNullable<ReturnType<typeof dueExperienceReminder>>;
type Outcome = "accepted" | "rejected" | "unknown";
type LineAvailability = "available" | "unavailable" | "unknown";
type Candidate = ExperienceReminderBooking & { preparation: NonNullable<ExperienceReminderBooking["preparation"]> };
type Receipt = Pick<Candidate, "id" | "kind" | "revision"> & { stage: ReminderStage };

export interface LiveReminderPorts {
  now(): number;
  list(scheduledAt: number): Promise<Candidate[]>;
  read(receipt: Receipt): Promise<Candidate | null>;
  claim(receipt: Receipt, scheduledAt: number): Promise<boolean>;
  settle(receipt: Receipt, outcome: Outcome): Promise<void>;
  lineAvailability(subject: string): Promise<LineAvailability>;
  sendLine(subject: string, message: string, receipt: Receipt): Promise<Outcome>;
  sendEmail(address: string, message: { subject: string; text: string }, receipt: Receipt): Promise<Outcome>;
}

const minute = 60_000;
const day = 24 * 60 * minute;
const tokyoOffset = 9 * 60 * minute;
const dispatchAt = 10 * 60 * minute;
const gracePeriod = 15 * minute;

export function isExperienceReminderRun(scheduledAt: number, actualAt: number) {
  return Number.isSafeInteger(scheduledAt) && scheduledAt > 0 &&
    (scheduledAt + tokyoOffset) % day === dispatchAt &&
    actualAt >= scheduledAt && actualAt < scheduledAt + gracePeriod;
}

export async function dispatchLiveExperienceReminders(scheduledAt: number, ports: LiveReminderPorts) {
  const counts = { due: 0, accepted: 0, rejected: 0, unknown: 0 };
  if (!isExperienceReminderRun(scheduledAt, ports.now())) return counts;
  for (const candidate of await ports.list(scheduledAt)) {
    if (!isExperienceReminderRun(scheduledAt, ports.now())) break;
    const stage = dueExperienceReminder(candidate, scheduledAt);
    if (!stage) continue;
    counts.due++;
    const receipt = { id: candidate.id, kind: candidate.kind, revision: candidate.revision, stage };
    if (!await ports.claim(receipt, scheduledAt)) continue;

    async function readCurrent() {
      if (!isExperienceReminderRun(scheduledAt, ports.now())) return null;
      const latest = await ports.read(receipt);
      return latest && latest.id === receipt.id && latest.kind === receipt.kind &&
        latest.revision === receipt.revision && dueExperienceReminder(latest, scheduledAt) === receipt.stage
        ? latest : null;
    }

    let outcome: Outcome = "unknown";
    try {
      const before = await readCurrent();
      if (!before) outcome = "rejected";
      else {
        const line = before.contact.line?.subject;
        const available = line ? await ports.lineAvailability(line) : "unavailable";
        const latest = await readCurrent();
        if (!latest || latest.contact.line?.subject !== line) outcome = "rejected";
        else if (available !== "unknown") {
          const copy = experienceReminderCopy(latest, stage);
          outcome = available === "available" && line
            ? await ports.sendLine(line, copy.line, receipt)
            : await ports.sendEmail(latest.contact.email, copy.email, receipt);
        }
      }
    } catch {
      // Unknown delivery cannot be retried by another provider.
    }
    await ports.settle(receipt, outcome);
    counts[outcome]++;
  }
  return counts;
}
