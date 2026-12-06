import { expect, it, vi } from "vitest";
import { dispatchLiveExperienceReminders, isExperienceReminderRun, type LiveReminderPorts } from "./live-experience-reminders";

const scheduled = Date.parse("2026-12-06T10:00:00+09:00");
const booking = {
  id: "fixture", kind: "direct", revision: 1, state: "confirmed",
  startsAt: Date.parse("2026-12-13T10:00:00+09:00"), changedAt: scheduled - 1,
  contact: { realName: "架空", email: "fixture@example.invalid", line: { subject: "U" + "a".repeat(32), displayName: "架空" } },
  preparation: { url: "https://fixture.invalid/experience/preparation#form=fixture", answered: false },
} as const;
function fixture() {
  const claimed = new Set<string>();
  return {
    now: () => scheduled + 1,
    list: async () => [booking],
    read: vi.fn<LiveReminderPorts["read"]>(async () => booking),
    claim: async ({id, stage}: Parameters<LiveReminderPorts["claim"]>[0]) => {
      const key = id+stage;
      if (claimed.has(key)) return false;
      claimed.add(key);
      return true;
    },
    settle: vi.fn<LiveReminderPorts["settle"]>(),
    lineAvailability: vi.fn<LiveReminderPorts["lineAvailability"]>(async () => "available"),
    sendLine: vi.fn<LiveReminderPorts["sendLine"]>(async () => "accepted"),
    sendEmail: vi.fn<LiveReminderPorts["sendEmail"]>(async () => "accepted"),
  } satisfies LiveReminderPorts;
}

it("runs the 10:00 JST occurrence only and accepts a limited platform delay", () => {
  expect(isExperienceReminderRun(scheduled, scheduled+14*60_000)).toBe(true);
  expect(isExperienceReminderRun(scheduled, scheduled+15*60_000)).toBe(false);
  expect(isExperienceReminderRun(scheduled+15*60_000, scheduled+15*60_000)).toBe(false);
});

it("claims the same revision and stage once across concurrent invocations", async () => {
  const f = fixture();
  await Promise.all([dispatchLiveExperienceReminders(scheduled, f), dispatchLiveExperienceReminders(scheduled, f)]);
  expect(f.sendLine).toHaveBeenCalledTimes(1);
  expect(f.sendEmail).not.toHaveBeenCalled();
  expect(f.settle).toHaveBeenCalledWith(expect.objectContaining({stage:"week"}), "accepted");
});

it("uses email only for a definitively unavailable LINE recipient", async () => {
  const unavailable = fixture();
  unavailable.lineAvailability.mockResolvedValue("unavailable");
  await dispatchLiveExperienceReminders(scheduled, unavailable);
  expect(unavailable.sendEmail).toHaveBeenCalledTimes(1);
  expect(unavailable.sendLine).not.toHaveBeenCalled();
  const uncertain = fixture();
  uncertain.sendLine.mockResolvedValue("unknown");
  await dispatchLiveExperienceReminders(scheduled, uncertain);
  expect(uncertain.sendEmail).not.toHaveBeenCalled();
  expect(uncertain.settle).toHaveBeenCalledWith(expect.anything(), "unknown");
});

it("rereads cancellation and replacement before dispatch", async () => {
  const canceled = fixture();
  canceled.read.mockResolvedValueOnce(booking).mockResolvedValueOnce({...booking,state:"canceled"});
  await dispatchLiveExperienceReminders(scheduled,canceled);
  expect(canceled.sendLine).not.toHaveBeenCalled();
  expect(canceled.sendEmail).not.toHaveBeenCalled();
});
