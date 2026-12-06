import { timingSafeEqual } from "node:crypto";
import { createAdminSlot, listAdminSlotBookings, listAdminSlots, SlotManagementError, stopAdminSlot } from "@/features/reservation/calendar-slot-management";
import { createSlotSchema, monthSchema, stopSlotSchema } from "@/features/reservation/slot-management-contract";

import { bookingSlotIdSchema } from "@/features/reservation/booking-share-contract";

export const runtime = "nodejs";
const headers = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };
const respond = (body: object, status = 200) => Response.json(body, { status, headers });
const reject = (status: number) => respond({ error: "RESERVATION_SLOTS_UNAVAILABLE" }, status);

async function handle(request: Request) {
  const token = process.env.MISOCA_RESERVATION_MANAGEMENT_TOKEN;
  const supplied = request.headers.get("authorization");
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return reject(503);
  if (!supplied || !/^Bearer [a-f0-9]{64}$/.test(supplied)
      || !timingSafeEqual(Buffer.from(supplied.slice(7)), Buffer.from(token))) return reject(401);

  const url = new URL(request.url);
  try {
    if (request.method === "GET") {
      if (url.searchParams.has("bookingSlot")) {
        const id = bookingSlotIdSchema.safeParse(url.searchParams.get("bookingSlot"));
        const cancellation = url.searchParams.get("cancellation");
        const expectedKeys = cancellation === "1" ? 2 : 1;
        if (!id.success || [...url.searchParams.keys()].length !== expectedKeys) return reject(400);
        return respond({ bookings: await listAdminSlotBookings(id.data, cancellation === "1") });
      }
      const month = monthSchema.safeParse(url.searchParams.get("month"));
      if (!month.success || [...url.searchParams.keys()].length !== 1) return reject(400);
      return respond({ slots: await listAdminSlots(month.data) });
    }
    if (url.search || request.headers.get("content-type") !== "application/json") return reject(400);
    const raw = await request.text();
    if (raw.length > 2400) return reject(413);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return reject(400); }
    if (request.method === "POST") {
      const input = createSlotSchema.safeParse(body);
      return input.success ? respond({ slot: await createAdminSlot(input.data) }, 201) : reject(400);
    }
    const input = stopSlotSchema.safeParse(body);
    return input.success ? respond({ slot: await stopAdminSlot(input.data.id, input.data.version) }) : reject(400);
  } catch (error) {
    return reject(error instanceof SlotManagementError ? error.status : 503);
  }
}

export { handle as GET, handle as POST, handle as PATCH };
