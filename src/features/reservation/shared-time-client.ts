import { createHash } from "node:crypto";
import { z } from "zod";
import type { sharedTimeSlot } from "./shared-time-calendar";

type Slot = NonNullable<ReturnType<typeof sharedTimeSlot>>;
const state = z.object({ state: z.enum(["held", "confirmed", "released", "occupied", "mismatch", "unknown"]).nullable() }).strict();

export function sharedTimeClient() {
  if (process.env.MISOCA_ROAST_SHARED_TIME_MODE !== "v1") return null;
  const origin = process.env.MISOCA_PURCHASE_BACKEND_ORIGIN;
  const key = process.env.MISOCA_GIFT_CALENDAR_TOKEN;
  if (!origin || !key || !/^[a-f0-9]{64}$/.test(key)) throw Error("SHARED_TIME_NOT_CONFIGURED");
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.origin !== origin) throw Error("SHARED_TIME_NOT_CONFIGURED");
  const endpoint = new URL("/api/internal/roast-shared-time", url);
  async function request(body: object) {
    const response = await fetch(endpoint, { method: "POST", redirect: "error", cache: "no-store",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(3500) });
    if (!response.ok) throw Error("SHARED_TIME_UNAVAILABLE");
    return response.json() as Promise<unknown>;
  }

  return {
    async action(action: "acquire" | "read" | "confirmed" | "released", slot: Slot, bookingRef: string) {
      const claimId = createHash("sha256").update(JSON.stringify([slot.eventId, bookingRef])).digest("hex");
      return state.parse(await request({ action, claim: { claimId, slot } })).state;
    },
    async blocked(slot: Slot) {
      return z.object({ blocked: z.boolean() }).strict().parse(await request({ action: "blocked", slot })).blocked;
    },
  };
}
