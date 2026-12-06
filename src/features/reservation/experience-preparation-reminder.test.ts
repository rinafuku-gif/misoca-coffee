import { expect, it } from "vitest";
import { preparationReminderCopy } from "./experience-preparation-reminder";

it("uses the first-party form and only reminds unanswered customers on the previous day", () => {
  const options = {
    name: "架空", date: "12月13日 10:00",
    preparation: { url: "https://fixture.invalid/experience/preparation#form=fixture", answered: false },
  };
  for (const stage of ["week", "day"] as const) {
    const copy = preparationReminderCopy({ ...options, stage });
    expect(copy.line).toContain(options.preparation.url);
    expect(copy.email.text).toContain(options.preparation.url);
    expect(copy.line.includes("まだこちらに届いていない")).toBe(stage === "day");
    expect(copy.email.text.includes("まだこちらに届いていない")).toBe(stage === "day");
    expect(copy.email.text).toContain("架空様");
    expect(copy.line).toContain("12月13日 10:00");
    expect(copy.email.text).not.toContain("焙きたての香り");
    if (stage === "day") {
      expect(copy.line).toContain("豆と一緒にお待ちしております");
      expect(copy.email.text).toContain("コーヒーの香りがする築300年の長屋門の焙煎所で、お待ちしております。");
    }
  }
  const complete = preparationReminderCopy({
    ...options, stage: "day", preparation: { ...options.preparation, answered: true },
  });
  expect(complete.line).not.toContain("事前フォーム");
  expect(complete.email.text).not.toContain(options.preparation.url);
  expect(complete.email.text).toContain("12月13日 10:00");
});
