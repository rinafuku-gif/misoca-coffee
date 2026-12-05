import { expect, it } from "vitest";
import { preparationLink, readPreparationToken } from "./experience-preparation-link";

it("round-trips the booking scope in a private fragment and rejects expired or altered links", () => {
  const key = "fe".repeat(32);
  const reservation = { kind: "calendar", eventId: "fixture-event", reservationRef: "13".repeat(32), startsAt: 8000 } as const;
  const url = new URL(preparationLink("https://fixture.invalid", key, reservation));
  const token = new URLSearchParams(url.hash.slice(1)).get("form")!;
  expect(url.search).toBe("");
  expect(url.toString()).not.toContain(reservation.eventId);
  expect(readPreparationToken(key, token, 7999)).toEqual(reservation);
  expect(readPreparationToken(key, token, 8000)).toBeNull();
  expect(readPreparationToken("00".repeat(32), token, 7999)).toBeNull();
  expect(readPreparationToken(key, (token[0] === "A" ? "B" : "A") + token.slice(1), 7999)).toBeNull();
});
