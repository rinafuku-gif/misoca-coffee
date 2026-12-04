import { z } from "zod";

export const experienceBeansPath = "/api/roast-diagnosis/experience-beans";
const lotKey = z.string().regex(/^[a-f0-9]{64}$/).optional();
export const experienceBeanSchema = z.object({
  name: z.string().trim().min(1).max(250),
  origin: z.string().max(100),
  flavor: z.string().max(200),
  roastWorldLotKey: lotKey,
  roastWorldLiveLotKey: lotKey,
}).strict();
export const experienceBeansResponse = z.object({
  configured: z.boolean(),
  items: z.array(experienceBeanSchema).max(400),
}).strict();
export type ExperienceBeans = z.infer<typeof experienceBeansResponse>;
