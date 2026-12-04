import { z } from "zod";

export const roastMeasurementHeader = "X-Misoca-Roast-Measurement";
export const roastMeasurementVersion = "2";
export const roastMeasurementWithSecondCrack = "2;finish=second-crack";
export const roastingTastingsPath = "/api/roast-diagnosis/tastings";
export const liveLotKeySchema = z.string().regex(/^[a-f0-9]{64}$/);
const recordedDrink = z.enum(["black","milk","espresso","iced"]);
const tastingContext = z.object({
  lot: liveLotKeySchema,
  batch: z.string().regex(/^\d{3,4}$/).refine(value=>Number(value)>=200 && Number(value)<=1000),
  drink: recordedDrink.or(z.literal("unknown")),
}).strict();
export const tastingPreferences = tastingContext.extend({
  aroma: z.enum(["citrus","floral","berry","nut","cocoa","unknown"]),
  acidity: z.enum(["bright","gentle","low","unknown"]),
  body: z.enum(["light","round","full","unknown"]),
  avoid: z.enum(["sharp","bitter","ferment","none"]),
});
export const tastingQuery = z.union([tastingPreferences, tastingContext]);
const timestamp = z.number().min(0).max(1100);
const temperatureNumber = z.number().min(75);
const temperature = temperatureNumber.max(280);
// Preheat is the Bullet's setpoint, with a separate upper limit from measured temperatures.
const preheatSetpoint = temperatureNumber.max(310);
const profile = z.object({
  preheat:preheatSetpoint,duration:timestamp,
  turning:z.tuple([timestamp,temperature]),
  crack:z.tuple([timestamp,temperature]),
  secondCrack:z.tuple([timestamp,temperature]).optional(),
  drop:z.tuple([timestamp,temperature]),
  lossPercent:z.number().min(9).max(24),
  controls:z.array(z.tuple([timestamp,z.int().min(0).max(9),z.int().min(1).max(9),z.int().min(1).max(9)])).min(3).max(120),
}).strict().refine(item=>item.turning[0]<item.crack[0] && item.crack[0]<item.drop[0]
  && (!item.secondCrack || (item.secondCrack[0]>item.crack[0] && item.secondCrack[0]<=item.drop[0]
    && item.secondCrack[1]>=item.crack[1] && item.secondCrack[1]<=245))
  && item.duration===item.drop[0] && item.controls.every(([at],index)=>at<item.duration && (!index || at>item.controls[index-1][0])));
export const liveTasteResponse = z.object({items:z.array(z.object({
  drink:recordedDrink,aroma:z.array(z.enum(["citrus","floral","berry","nut","cocoa"])).min(1).max(5),
  acidity:z.enum(["bright","gentle","low"]),body:z.enum(["light","round","full"]),
  offNotes:z.array(z.enum(["sharp","bitter","ferment"])).max(3),profile,
}).strict()).max(20)}).strict();
export type LiveTasting = z.infer<typeof liveTasteResponse>["items"][number];

const unassignedRoastWorldBean = "00000000-0000-0000-0000-000000000000";

export async function liveRecordedLotKey(id: string) {
  if (id === unassignedRoastWorldBean || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return undefined;
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("roastworld:bean:" + id));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
}
