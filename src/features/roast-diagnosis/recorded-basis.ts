import data from "./recorded-basis.generated.json";
import { recommendProfile } from "./profile.mjs";
import type { LiveTasting } from "./live-tastings";

type Answers = { aroma: string; acidity: string; body: string; avoid: string; drink: string };
type MeasuredProfile = {
  preheat: number;
  duration: number;
  turning: number[];
  crack: number[];
  secondCrack?: number[];
  drop: number[];
  lossPercent: number;
  controls: number[][];
};
type Recorded = MeasuredProfile & { bandCount: number };
type Tasting = {
  drink: string;
  aroma: string[];
  acidity: string;
  body: string;
  offNotes: string[];
  profile: MeasuredProfile;
  band: number;
};
type Cohort = { count: number; profiles: (Recorded | null)[]; tastings?: Tasting[];
  secondCrackProfile?: MeasuredProfile; longerSecondCrackProfile?: MeasuredProfile; sparseSecondCrackCount?: number };
const batches: Record<string, Cohort> = data.batches;
const origins: Record<string, Record<string, Cohort>> = data.origins;
const lots: Record<string, { country: string | null; batches: Record<string, Cohort> }> = data.lots;
const lotNames: Record<string, string> = data.lotNames;
const unassignedBatchReferences: Record<string, MeasuredProfile> = data.unassignedBatchReferences;
export const recordedBatches = [...new Set([
  ...Object.entries(batches).filter(([, cohort]) => cohort.profiles.some(Boolean)).map(([batch]) => Number(batch)),
  ...Object.keys(unassignedBatchReferences).map(Number),
])].sort((a, b) => a - b);
export const secondCrackBatches = Object.entries(batches).filter(([, cohort]) => cohort.secondCrackProfile).map(([batch]) => Number(batch));

export function normalizeRecordedLotName(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

export async function recordedLotKey(value: string) {
  const bytes = new TextEncoder().encode(normalizeRecordedLotName(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function archiveLotId(key: string) {
  if (!/^[a-f0-9]{64}$/.test(key)) return undefined;
  if (Object.hasOwn(lotNames, key)) return lotNames[key];
  return Object.hasOwn(lots, key) ? key : undefined;
}

export async function knownRecordedLotKey(value: string) {
  const name = normalizeRecordedLotName(value);
  if (!name || name.length > 100) return undefined;
  const key = await recordedLotKey(name);
  return Object.hasOwn(lotNames, key) ? key : undefined;
}

const aromaPoints: Record<string, number> = { citrus: -1.6, floral: -1.3, berry: -0.55, nut: 0.35, cocoa: 1.5 };
const acidityPoints: Record<string, number> = { bright: -1.35, gentle: 0, low: 1.25 };
const bodyPoints: Record<string, number> = { light: -0.9, round: 0, full: 0.9 };
const drinkPoints: Record<string, number> = { black: 0, milk: 0.25, espresso: 0.2, iced: -0.15 };
const bands = ["仕上げ軽め", "やや軽め", "中間", "ややしっかり", "仕上げしっかり"];

function direction({ aroma, acidity, body, avoid, drink }: Answers, plan: ReturnType<typeof recommendProfile>["key"]) {
  if ([aroma, acidity, body].every(value => !value || value === "unknown")) return null;
  if (plan === "secondCrack") return 4;
  let score = 2 + (aromaPoints[aroma] ?? 0) + (acidityPoints[acidity] ?? 0) + (bodyPoints[body] ?? 0) + (drinkPoints[drink] ?? 0);
  if (plan === "light") score = Math.min(score, 1);
  if (plan === "finish" || plan === "lot" || plan === "clean") score = Math.max(1, Math.min(score, 2.2));
  if (plan === "round" || plan === "mellowBody") score = Math.max(2, Math.min(score, 3));
  if (plan === "deep") score = Math.max(score, 3);
  if (avoid === "bitter") score = Math.min(score, 2.2);
  if (avoid === "sharp") score = Math.max(score, acidity === "bright" ? 1 : 2);
  return Math.max(0, Math.min(4, Math.round(score)));
}

function time(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}${seconds % 1 === 0.5 ? ".5" : ""}`;
}

function formatControl([, power, fan, drum]: number[]) {
  return `火力 P${power}・排気 F${fan}・回転 D${drum}`;
}

function settingAt(controls: number[][], at: number) {
  for (let index = controls.length - 1; index >= 0; index--) {
    const control = controls[index];
    if (control[0] <= at) return `${formatControl(control)}（${time(control[0])}から）`;
  }
  return "その時点の設定記録なし";
}

function matchesTasting(tasting: Tasting, answers: Answers) {
  const { aroma, acidity, body, avoid } = answers;
  const matches = (wanted: string, measured: string) => !wanted || wanted === "unknown" || wanted === measured;
  return matches(acidity, tasting.acidity) && matches(body, tasting.body)
    && (!aroma || aroma === "unknown" || tasting.aroma.includes(aroma)) && !tasting.offNotes.includes(avoid);
}

function representativeTasting(matches: Tasting[], band: number): Tasting | undefined {
  if (matches.length < 3) {
    return matches.sort((a, b) => Math.abs(a.band - band) - Math.abs(b.band - band))[0];
  }
  // Use the same four measures and scales as the archived reference compiler.
  // The center ranks actual roasts. It is never used as a synthetic recipe.
  const metrics = ({ drop, crack, lossPercent, preheat }: MeasuredProfile) =>
    [drop[1] / 2, (drop[0] - crack[0]) / 30, lossPercent / 3, preheat / 25];
  const candidates = matches.map(tasting => ({ tasting, values: metrics(tasting.profile) }));
  const center = candidates[0].values.map((_, index) => {
    const ordered = candidates.map(candidate => candidate.values[index]).sort((a, b) => a - b);
    return (ordered[Math.floor((ordered.length - 1) / 2)] + ordered[Math.floor(ordered.length / 2)]) / 2;
  });
  const distance = (candidate: typeof candidates[number]) =>
    candidate.values.reduce((difference, value, index) => difference + Math.abs(value - center[index]), 0);
  return candidates.sort((a, b) => distance(a) - distance(b) ||
    Math.abs(a.tasting.band - band) - Math.abs(b.tasting.band - band))[0].tasting;
}

export function findRecordedBasis(answers: Answers, enteredBatch: number | null, country: string, lotKey?: string, live?: LiveTasting[]) {
  const plan = recommendProfile(answers).key;
  const secondCrackTarget = plan === "secondCrack";
  const prefersLongerFinish = answers.aroma === "cocoa";
  // The alternative is a real, longer recorded finish at the same charge.
  // For sparse coverage keep the only measured example, without extrapolation.
  const markedProfile = (cohort?: Cohort) =>
    (prefersLongerFinish ? cohort?.longerSecondCrackProfile : undefined) ?? cohort?.secondCrackProfile;
  const band = direction(answers, plan);
  if (band === null) return { status: "taste" as const };
  const matchedByName = Boolean(lotKey && Object.hasOwn(lotNames, lotKey));
  const archiveKey = lotKey && archiveLotId(lotKey);
  const lot = archiveKey && Object.hasOwn(lots, archiveKey) ? lots[archiveKey] : undefined;
  const lotMatchesCountry = lot && (!country || !lot.country || lot.country === country);
  const lotBatches = lotMatchesCountry ? Object.entries(lot.batches).map(([weight, group]) => ({ weight: Number(weight), group })) : [];
  const targetProfile = (group: Cohort) => secondCrackTarget ? markedProfile(group) : group.profiles[band];
  const initialLotWeight = enteredBatch === null ? lotBatches
    .filter(({ group }) => targetProfile(group) || group.profiles.some(Boolean))
    .sort((a, b) => Number(Boolean(targetProfile(b.group))) - Number(Boolean(targetProfile(a.group)))
      || b.group.count - a.group.count || a.weight - b.weight)[0] : undefined;
  const batch = enteredBatch ?? initialLotWeight?.weight;
  if (batch === undefined) return { status: "batch_required" as const };
  const sameOrigin = country ? origins[country]?.[batch] : undefined;
  const sameLot = lotMatchesCountry ? lot.batches[batch] : undefined;
  const tastingSource: Tasting[] = matchedByName ? [] : enteredBatch !== null && live !== undefined ? live.map(tasting=>({
    ...tasting, band:data.finishBandLimits.filter(limit=>tasting.profile.drop[1]>limit).length,
  })) : sameLot?.tastings ?? [];
  const tastings = tastingSource.filter(tasting => answers.drink === "unknown" || tasting.drink === answers.drink);
  const matchedTastings = tastings.filter(tasting => matchesTasting(tasting, answers));
  // A measured cup that matches the guest is direct evidence. A missing
  // event annotation only limits what we can say about the finish.
  const withSecondCrack = secondCrackTarget ? matchedTastings.filter(tasting => tasting.profile.secondCrack) : [];
  const tasted = enteredBatch === null ? undefined
    : representativeTasting(withSecondCrack.length ? withSecondCrack : matchedTastings, band);
  if (enteredBatch !== null && tastings.length && !matchedTastings.length) {
    return { status: "unmatched" as const, batch, lotMatch: "known_missing" as const, tasteConflict: true };
  }
  const lotBand = sameLot?.profiles
    .flatMap((profile, index) => profile ? [{ index, entries: profile.bandCount }] : [])
    .sort((a, b) => Math.abs(a.index - band) - Math.abs(b.index - band) || b.entries - a.entries)[0]?.index;
  const exactProfile = sameLot && targetProfile(sameLot);
  const nearby = enteredBatch !== null && !tasted && !exactProfile
    ? lotBatches
      .filter(({ weight, group }) => weight !== batch && Math.abs(weight - batch) <= Math.min(batch * 0.05, 20)
        && targetProfile(group))
      .sort((a, b) => Math.abs(a.weight - batch) - Math.abs(b.weight - batch) || b.group.count - a.group.count)[0]
    : undefined;
  const sameLotComparison = !tasted && !exactProfile && !nearby && lotBand !== undefined;
  const comparableLot = Boolean(tasted || exactProfile || sameLotComparison);
  const cohort = comparableLot ? sameLot
    : nearby?.group ?? (secondCrackTarget ? [sameOrigin, batches[batch]].find(group => group?.secondCrackProfile)
    : sameOrigin?.profiles[band] ? sameOrigin : batches[batch]);
  const observedBand = sameLotComparison ? lotBand ?? band : band;
  const observed = !secondCrackTarget || sameLotComparison ? cohort?.profiles[observedBand] : undefined;
  const markedReference = secondCrackTarget ? markedProfile(cohort) : undefined;
  const ordinaryReference = tasted?.profile ?? exactProfile ?? observed ?? markedReference;
  // A single unassigned roast is not part of the archive's measured cohorts.
  // Only use it for an explicit, equal load and a matching finish band.
  const unassigned = enteredBatch !== null && !ordinaryReference ? unassignedBatchReferences[batch] : undefined;
  const unassignedBand = unassigned ? data.finishBandLimits.filter(limit => unassigned.drop[1] > limit).length : undefined;
  const unassignedReference = unassignedBand === band ? unassigned : undefined;
  const selected = ordinaryReference ?? unassignedReference;
  const namedLotReference = matchedByName && Boolean(initialLotWeight || exactProfile || nearby || sameLotComparison);
  const lotMatch = unassignedReference ? "unassigned_batch_reference" as const
    : namedLotReference ? "named_lot_reference" as const
    : initialLotWeight ? "recorded_lot_weight" as const
    : tasted || exactProfile ? "exact" as const
    : nearby ? "nearby_lot_reference" as const
    : sameLotComparison ? "same_lot_reference" as const
    : !lotKey ? null
    : lotMatchesCountry ? "known_missing" as const : "not_found" as const;
  if (!selected) return { status: "unmatched" as const, batch, lotMatch, tasteConflict: false };
  const [turnTime, turnBt] = selected.turning;
  const [crackTime, crackIbts] = selected.crack;
  const [dropTime, dropIbts] = selected.drop;
  const development = dropTime - crackTime;
  const second = selected.secondCrack;
  const secondCrackRows = second
    ? [["2ハゼ開始", `${time(second[0])} ／ IBTS ${second[1].toFixed(1)}℃`]]
    : [];
  const measuredBand = second ? data.finishBandLimits.filter(limit => dropIbts > limit).length : observedBand;
  const markedDirection = cohort?.longerSecondCrackProfile === selected ? "2ハゼ開始後の時間が長めの実測"
    : cohort?.longerSecondCrackProfile && cohort.secondCrackProfile === selected ? "2ハゼ開始後の時間が短めの実測"
    : "2ハゼ開始を記録";
  return {
    status: "ready" as const, batch, measuredBatch: nearby?.weight ?? batch,
    comparisonOnly: lotMatch !== "exact", lotMatch, finishAligned: Boolean(tasted || exactProfile || nearby),
    matchedCountry: Boolean(country && (comparableLot || nearby ? lot?.country === country : cohort && cohort === sameOrigin)),
    sampleCount: unassignedReference ? 1 : cohort?.count ?? tastings.length, bandCount: tasted ? null : observed?.bandCount, band: tasted?.band ?? measuredBand,
    tasteMatchCount: tasted ? matchedTastings.length : 0,
    tastingDrink: tasted?.drink,
    sparseSecondCrackCount: tasted ? null : cohort?.sparseSecondCrackCount ?? null,
    secondCrackRecorded: Boolean(second),
    direction: tasted ? "試飲で確認した候補"
      : namedLotReference ? (second && secondCrackTarget ? markedDirection : bands[measuredBand])
      : nearby ? "同じ豆・近い投入量の実測"
      : second && secondCrackTarget ? markedDirection : sameLotComparison ? `同じ豆の比較用・${bands[observedBand]}` : bands[observedBand],
    rows: [
      ["予熱", `${selected.preheat}℃`],
      ["折り返し", `${time(turnTime)} ／ BT ${turnBt.toFixed(1)}℃`],
      ["1ハゼ", `${time(crackTime)} ／ IBTS ${crackIbts.toFixed(1)}℃`],
      ...secondCrackRows,
      ["取り出し", `${time(dropTime)} ／ IBTS ${dropIbts.toFixed(1)}℃`],
      ["1ハゼから取り出し", `${time(development)} ／ 焙煎時間の ${Math.round(development / dropTime * 100)}%`],
      ...(second ? [["2ハゼから取り出し", time(dropTime - second[0])]] : []),
      ["焙煎による重量減", `${selected.lossPercent.toFixed(1)}%`],
    ],
    checkpointControls: [
      ["1ハゼ時", settingAt(selected.controls, crackTime)],
      ...(second ? [["2ハゼ時", settingAt(selected.controls, second[0])]] : []),
      ["取り出し直前", settingAt(selected.controls, dropTime)],
    ],
    controls: selected.controls.map(control => [time(control[0]), formatControl(control)]),
  };
}
