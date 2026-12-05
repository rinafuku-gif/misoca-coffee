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
    expect(copy.line.includes("まだ届いていません")).toBe(stage === "day");
  }
  const complete = preparationReminderCopy({
    ...options, stage: "day", preparation: { ...options.preparation, answered: true },
  });
  expect(complete.line).not.toContain("事前フォーム");
  expect(complete.email.text).not.toContain(options.preparation.url);
  expect(complete.email.text).toContain("12月13日 10:00");
});
