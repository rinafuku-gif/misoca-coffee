import { describe, expect, it } from "vitest";
import { experienceRefund } from "./cancellation-policy";

describe("焙煎体験のキャンセル規定", () => {
  it.each([
    ["2026-12-11T23:59:59.999+09:00", false, 0, 8800],
    ["2026-12-12T00:00:00+09:00", false, 50, 4400],
    ["2026-12-13T00:00:00+09:00", false, 100, 0],
    ["2026-12-11T15:00:00+09:00", true, 100, 0],
  ])("日本時間 %s（無断=%s）", (time, noShow, rate, refundYen) => {
    expect(experienceRefund("2026-12-13", Date.parse(time), 8800, noShow)).toEqual({ rate, refundYen });
  });
});
