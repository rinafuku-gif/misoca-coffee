import { expect, it, vi } from "vitest";
import { reconcileSharedTimeCalendar, sharedTimeSlot, sharedTimeStopProperty } from "../shared-time-calendar";

it("stops a staggered group and reopens it without changing a manual stop", async () => {
  const at = (time: string) => ({ dateTime: `2026-12-13T${time}:00+09:00` });
  const pair = { id: "pair", summary: "予約可能｜ペア・プライベート", start: at("10:00"), end: at("12:00") };
  const group = { id: "group", etag: "version", summary: "予約可能｜グループ",
    start: at("11:00"), end: at("13:00"),
    extendedProperties: { private: { misocaIntakeStoppedAt: "1797111000000" } } };
  const adjacent = { ...group, id: "adjacent", start: at("12:00"), end: at("13:00") };
  const patch = vi.fn();
  const slot = sharedTimeSlot(pair)!;
  await reconcileSharedTimeCalendar([group, adjacent], slot, async () => true, patch);
  expect(patch).toHaveBeenCalledExactlyOnceWith("group", "version", {
    extendedProperties: { private: { ...group.extendedProperties.private, [sharedTimeStopProperty]: "1" } },
  });
  const updated = { ...group, extendedProperties: patch.mock.calls[0][2].extendedProperties };
  patch.mockClear();
  await reconcileSharedTimeCalendar([updated], slot, async () => false, patch);
  expect(patch).toHaveBeenCalledExactlyOnceWith("group", "version", {
    extendedProperties: { private: { ...group.extendedProperties.private, [sharedTimeStopProperty]: "0" } },
  });
});
