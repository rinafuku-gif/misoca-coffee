import { describe, expect, it } from "vitest";
import { prepareExperienceAnswers } from "./experience-preparation";

const answers = {
  frequency: "daily",
  roastedBefore: false,
  note: "  当日は浅煎りも試したいです。  ",
  preferences: { aroma: "citrus", acidity: "bright", body: "light", avoid: "none", drink: "black" },
};

describe("experience preparation", () => {
  it("uses the existing preference diagnosis and normalizes the note", () => {
    expect(prepareExperienceAnswers(answers)).toMatchObject({
      note: "当日は浅煎りも試したいです。",
      diagnosis: { key: "light" },
    });
  });

  it("rejects unsupported answers and client-supplied diagnosis results", () => {
    expect(prepareExperienceAnswers({ ...answers, preferences: { ...answers.preferences, aroma: "toString" } })).toBeNull();
    expect(prepareExperienceAnswers({ ...answers, diagnosis: { key: "light" } })).toBeNull();
  });
});
