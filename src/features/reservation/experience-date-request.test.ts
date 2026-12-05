import { describe, expect, it, vi } from "vitest";
import { createExperienceDateRequests, type ExperienceDateRequest } from "./experience-date-request";

const next = { day: "2026-12-20", start: "10:00" };
const alternate = { day: "2026-12-21", start: "14:00" };
const input = {
  requestId: "09ad20f2-d71f-4e93-ab2f-123456789abc", kind: "group", guests: 3,
  ticket: "a".repeat(64), candidates: [next], contact: { realName: "架空の予約者", email: "roaster@example.invalid" },
  channel: "email", note: "",
};
function fixture() {
  const rows = new Map<string, ExperienceDateRequest>();
  let offer: string | undefined;
  const calendar = vi.fn(async (_record: ExperienceDateRequest, _command: "confirm" | "cancel") => "applied" as const);
  const api = createExperienceDateRequests({
    now: () => Date.parse("2026-12-06T10:00:00+09:00"),
    async voucherForToken(token) { return token === input.ticket ? { id: "paid-group", kind: "group", paidSeats: 3 } : null; },
    async create(record) {
      const current = rows.get(record.id);
      if (current) return current;
      rows.set(record.id, record);
      return record;
    },
    async read(id) { return rows.get(id) ?? null; },
    async compareAndSet(id, revision, update) {
      if (rows.get(id)?.revision !== revision) return false;
      rows.set(id, update.record);
      if (update.notice?.kind === "offer") offer = update.notice.offerToken;
      return true;
    },
    calendar,
  });
  return { api, calendar, offer: () => offer };
}

describe("prepaid date requests", () => {
  it("rejects unpaid or over-capacity group requests and accepts a paid ticket", async () => {
    const { api } = fixture();
    expect(await api.submit({ ...input, ticket: "b".repeat(64) })).toBeNull();
    expect(await api.submit({ ...input, guests: 4 })).toBeNull();
    expect(await api.submit({ ...input, candidates: [next, next] })).toBeNull();
    expect(await api.submit(input)).toMatchObject({ state: "requested", voucher: "paid-group" });
  });

  it("offers an alternate date, confirms once, and cancels from the store", async () => {
    const { api, calendar, offer } = fixture();
    await api.submit(input);
    expect(await api.propose(input.requestId, alternate)).toMatchObject({ state: "offered", selected: alternate });
    expect(await api.acceptOffer(input.requestId, "x".repeat(64))).toBeNull();
    expect(await api.acceptOffer(input.requestId, offer()!)).toMatchObject({ state: "confirmed" });
    expect(await api.acceptOffer(input.requestId, offer()!)).toBeNull();
    expect(await api.close(input.requestId, "cancel")).toMatchObject({ state: "canceled" });
    expect(await api.close(input.requestId, "cancel")).toMatchObject({ state: "canceled" });
    expect(calendar.mock.calls.map(([, command]) => command)).toEqual(["confirm", "cancel"]);
  });
});
