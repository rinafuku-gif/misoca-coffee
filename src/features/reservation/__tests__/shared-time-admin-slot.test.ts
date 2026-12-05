import { afterEach, expect, it, vi } from "vitest";
import { createAdminSlot } from "../calendar-slot-management";
import { slotTypeProperties } from "../calendar-slot-state";

const mock = vi.hoisted(() => ({ list: vi.fn(), insert: vi.fn(), blocked: vi.fn(), enabled: true }));
vi.mock("../calendar-client", () => ({
  getCalendarClient: () => ({ events: { list: mock.list, insert: mock.insert } }),
  getCalendarId: () => "fixture",
}));
vi.mock("../shared-time-client", () => ({
  sharedTimeClient: () => mock.enabled ? { blocked: mock.blocked } : null,
}));

afterEach(() => vi.clearAllMocks());
const day = "2026-12-13";
const type = "グループ焙煎体験";
const now = Date.parse("2026-12-06T00:00:00+09:00");
const desired = { day, start: "10:00", end: "12:00", type } as const;
const pair = { id: "fixture-pair", summary: "予約可能｜ペア・プライベート",
  start: { dateTime: day + "T10:00:00+09:00" }, end: { dateTime: day + "T12:00:00+09:00" } };

it("adds the complementary slot only with shared time enabled and unclaimed", async () => {
  mock.list.mockResolvedValue({ data: { items: [pair] } });
  mock.insert.mockImplementation(async ({ requestBody }) => ({ data: { ...requestBody, etag: '"fixture-etag"' } }));
  mock.enabled = false;
  await expect(createAdminSlot(desired, now)).rejects.toMatchObject({ status: 409 });
  mock.enabled = true;
  mock.blocked.mockResolvedValueOnce(true);
  await expect(createAdminSlot(desired, now)).rejects.toMatchObject({ status: 409 });
  await expect(createAdminSlot({ ...desired, end: "13:00" }, now)).rejects.toMatchObject({ status: 409 });
  expect(mock.insert).not.toHaveBeenCalled();

  mock.blocked.mockResolvedValueOnce(false);
  await expect(createAdminSlot(desired, now)).resolves.toMatchObject({ type, status: "open" });
  expect(mock.insert).toHaveBeenCalledWith(expect.objectContaining({ sendUpdates: "none" }));
  mock.list.mockResolvedValue({ data: { items: [{ ...pair, id: "existing-group", summary: "予約可能｜グループ",
    extendedProperties: { private: slotTypeProperties(type) } }] } });
  await expect(createAdminSlot(desired, now)).rejects.toMatchObject({ status: 409 });
  expect(mock.insert).toHaveBeenCalledTimes(1);
});
