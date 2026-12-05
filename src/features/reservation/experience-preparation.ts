import { z } from "zod";
import { choices, recommendProfile } from "@/features/roast-diagnosis/profile.mjs";

const select = <Options extends Record<string, string>>(options: Options) =>
  z.custom<Extract<keyof Options, string>>(
    value => typeof value === "string" && Object.hasOwn(options, value),
    "選択肢からお選びください。",
  );

export const preparationQuestions = [
  { field: "aroma", label: "好きな香り", options: choices.aroma },
  { field: "acidity", label: "酸味の好み", options: choices.acidity },
  { field: "body", label: "口当たりの好み", options: choices.body },
  { field: "avoid", label: "避けたい味や香り", options: choices.avoid },
  { field: "drink", label: "普段の飲み方", options: choices.drink },
] as const;

export const experiencePreparationInput = z.object({
  frequency: z.enum(["daily", "weekly", "occasionally", "rarely"]),
  roastedBefore: z.boolean(),
  note: z.string().trim().max(400),
  preferences: z.object({
    aroma: select(choices.aroma),
    acidity: select(choices.acidity),
    body: select(choices.body),
    avoid: select(choices.avoid),
    drink: select(choices.drink),
  }).strict(),
}).strict();

export type ExperiencePreparationInput = z.infer<typeof experiencePreparationInput>;

export function prepareExperienceAnswers(input: unknown) {
  const result = experiencePreparationInput.safeParse(input);
  if (!result.success) return null;
  const { key, title } = recommendProfile(result.data.preferences);
  return { ...result.data, diagnosis: { key, title } };
}
