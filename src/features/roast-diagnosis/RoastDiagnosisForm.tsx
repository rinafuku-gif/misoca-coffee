"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CoffeeSelection, type RoastBeanChoice } from "./CoffeeSelection";
import { countries, flavorFromAroma, roastCountryCode, type Country, type Flavor } from "./coffee-selection";
import { aillioReference, baselineInstruction, choices, profileCheckpoints, recommendProfile } from "./profile.mjs";
import { findRecordedBasis, normalizeRecordedLotName, recordedBatches, recordedLotKey, secondCrackBatches } from "./recorded-basis";
import { liveTasteResponse, roastMeasurementHeader, roastMeasurementVersion, roastMeasurementWithSecondCrack, roastingTastingsPath, tastingPreferences, type LiveTasting } from "./live-tastings";
import styles from "./print.module.css";

const steps = [
  { label: "香り", title: "どんな香りが好きですか？", fields: ["aroma"] },
  { label: "味わい", title: "酸味と口あたりの好みは？", fields: ["acidity", "body"] },
  { label: "飲み方", title: "どう飲むことが多いですか？", fields: ["drink", "avoid"] },
] as const;

const options: Record<keyof typeof choices, Record<string, string>> = choices;
const emptyAnswers = { aroma: "", acidity: "", body: "", drink: "", avoid: "" };
const emptyReference = { lot: "", batch: "", reference: "", note: "" };
const audience = { self: "自分用", gift: "贈り物" } as const;
const pendingEvidence = {
  firstAction: "この豆の試飲記録を確認中",
  target: "照合後に仕上がりを判断",
  action: "同じ豆と投入量の試飲記録を照合しています。",
  drinking: "希望の香り・酸味・口あたりに合うか確認します。",
  checkpoints: [["記録の照合", "確認が済んでから、同じ条件の実測と試作を比べます。"]],
};
const conflictingEvidence = {
  firstAction: "同じ飲み方で試飲してから、焙煎を決める",
  target: "希望の味と照合して決める",
  action: "この豆の確認済み試飲に、希望と一致する記録がありません。現在の試飲を見直し、同じ豆で再試作するか、別の豆を試します。",
  drinking: "希望の飲み方で、香り・酸味・口あたりのどこに違いが出たかを確認します。",
  checkpoints: [
    ["試飲の確認", "希望に合わなかった味を、実際の一杯で確認します。"],
    ["次に試す条件", "同じ豆と投入量で試作するか、別の豆を比較するかを焙煎士と決めます。"],
    ["仕上がりの記録", "試飲後に焙煎の目安を決め、当日の記録と一緒に残します。"],
  ],
};

const inputClass = "mt-2 w-full min-h-11 border border-karekusa/55 bg-kominka-white px-3 py-2 font-sans focus-visible:outline-2 focus-visible:outline-karekusa";
const buttonBase = "inline-flex min-h-11 items-center justify-center px-5 py-2 text-base font-medium tracking-wide transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-karekusa";
const primary = `${buttonBase} border border-karekusa bg-karekusa text-kominka-white hover:bg-karekusa-dark`;
const secondary = `${buttonBase} border border-karekusa/55 text-karekusa hover:bg-tsuchikabe`;
const summaryClass = "min-h-11 cursor-pointer py-3 font-medium text-karekusa marker:text-karekusa focus-visible:outline-2 focus-visible:outline-karekusa";
const linkClass = "inline-block min-h-6 text-karekusa underline underline-offset-4 hover:text-karekusa-dark";

function ChoiceGroup({ name, legend, values, value, onChange }: {
  name: string;
  legend: string;
  values: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-sans font-medium tracking-wide text-sumi">{legend}</legend>
      <div className="grid gap-2 min-[360px]:grid-cols-2">
        {Object.entries(values).map(([choice, label]) => (
          <label key={choice} className="flex min-h-12 cursor-pointer items-center gap-2.5 border border-usuzumi bg-kominka-white px-3 py-3 leading-snug text-karekusa-dark hover:border-karekusa has-checked:border-karekusa has-checked:bg-tsuchikabe has-checked:font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-karekusa">
            <input className="size-[18px] shrink-0 accent-karekusa" type="radio" name={name} value={choice} checked={value === choice} onChange={() => onChange(choice)} />
            <span className="min-w-0 break-words">{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ProfileTable({ caption, label, rows }: { caption: string; label: string; rows: readonly (readonly string[])[] }) {
  return (
    <table className="my-4 w-full border-collapse text-left leading-relaxed">
      <caption className="mb-2 text-left font-medium text-pretty text-konsumi">{caption}</caption>
      <thead className="bg-tsuchikabe">
        <tr><th scope="col" className="w-1/3 px-3 py-2 font-medium text-karekusa">段階</th><th scope="col" className="px-3 py-2 font-medium text-karekusa">{label}</th></tr>
      </thead>
      <tbody>
        {rows.map(([phase, detail]) => (
          <tr key={phase} className="border-b border-usuzumi align-top">
            <th scope="row" className="px-3 py-2 font-medium text-karekusa">{phase}</th>
            <td className="px-3 py-2">{detail}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function printReport(text: string) {
  const { body } = document;
  const sheet = document.createElement("pre");
  sheet.className = styles.printSheet;
  sheet.textContent = text;
  body.append(sheet);
  body.classList.add(styles.printActive);
  const cleanup = () => {
    body.classList.remove(styles.printActive);
    sheet.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  try {
    window.print();
  } catch {
    cleanup();
  }
}

const formatRows = (rows: readonly (readonly string[])[]) => rows.map(([phase, detail]) => `${phase}　${detail}`).join("\n");

export function RoastDiagnosisForm() {
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<keyof typeof audience>("self");
  const [answers, setAnswers] = useState(emptyAnswers);
  const [memo, setMemo] = useState("");
  const [reference, setReference] = useState(emptyReference);
  const [resolvedLot, setResolvedLot] = useState<{ name: string; key?: string } | null>(null);
  const [flavor, setFlavor] = useState<Flavor | "" | null>(null);
  const [country, setCountry] = useState<Country | "">("");
  const [green, setGreen] = useState<Country | "">("");
  const [roastBean, setRoastBean] = useState<RoastBeanChoice | null>(null);
  const [liveTaste, setLiveTaste] = useState<{ query:string; items:LiveTasting[] | null }>();
  const [error, setError] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "withMeasurements" | "manual">("idle");
  const [manualCopy, setManualCopy] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusPending = useRef(false);
  const profileDetails = useRef<HTMLDetailsElement>(null);
  const referenceDetails = useRef<HTMLDetailsElement>(null);
  const manualText = useRef<HTMLTextAreaElement>(null);
  const weightInput = useRef<HTMLInputElement>(null);
  const weightListId = useId();
  const beanSectionId = useId();
  const profileSectionId = useId();

  const question = steps[step];
  const result = step < steps.length ? null : recommendProfile(answers);
  const batchValue = Number(reference.batch);
  const batch = Number.isSafeInteger(batchValue) && batchValue > 0 ? batchValue : null;
  const lotName = normalizeRecordedLotName(reference.lot);
  const currentLot = resolvedLot?.name === lotName ? resolvedLot : null;
  const liveLot = roastBean?.liveLotKey;
  const selection = result && tastingPreferences.safeParse({ lot: liveLot, batch: String(batch), ...answers });
  const measurementVersion = result?.key === "secondCrack" ? roastMeasurementWithSecondCrack : roastMeasurementVersion;
  const liveQuery = selection && selection.success ? new URLSearchParams(selection.data).toString() : null;
  const currentLiveTaste = liveQuery && liveTaste?.query===liveQuery ? liveTaste : null;
  const livePending = !!liveQuery && !currentLiveTaste;

  useEffect(() => {
    if (!lotName) return;
    let current = true;
    void recordedLotKey(lotName).then(
      key => { if (current) setResolvedLot({ name: lotName, key }); },
      () => { if (current) setResolvedLot({ name: lotName }); },
    );
    return () => { current = false; };
  }, [lotName]);

  useEffect(() => {
    if (!liveQuery) return;
    const controller=new AbortController();
    fetch(roastingTastingsPath+"?"+liveQuery,{
      signal:controller.signal, cache:"no-store", credentials:"omit",
      headers:{[roastMeasurementHeader]:measurementVersion},
    })
      .then(async response=>response.ok ? liveTasteResponse.parse(await response.json()).items : null)
      .then(items=>{if (!controller.signal.aborted) setLiveTaste({query:liveQuery,items});})
      .catch(()=>{if (!controller.signal.aborted) setLiveTaste({query:liveQuery,items:null});});
    return ()=>controller.abort();
  }, [liveQuery,measurementVersion]);

  useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    heading.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "start" });
  }, [step]);

  useEffect(() => {
    if (copyState !== "manual") return;
    manualText.current?.focus();
    manualText.current?.select();
  }, [copyState]);

  function goTo(index: number) {
    setError(false);
    setCopyState("idle");
    setManualCopy("");
    focusPending.current = true;
    setStep(index);
  }

  function next() {
    const missing = question?.fields.find((field) => !answers[field]);
    if (missing) {
      setError(true);
      panel.current?.querySelector<HTMLInputElement>(`input[name="${missing}"]`)?.focus();
      return;
    }
    goTo(step + 1);
  }

  function answer(field: keyof typeof answers, value: string) {
    setAnswers((current) => ({ ...current, [field]: value }));
    if (value !== answers[field]) setLiveTaste(undefined);
    if (field === "aroma" && value !== answers.aroma) {
      setFlavor(null);
      setCountry("");
    }
    setError(false);
  }

  function restart() {
    setLiveTaste(undefined);
    setAnswers(emptyAnswers);
    setMode("self");
    setMemo("");
    setReference(emptyReference);
    setFlavor(null);
    setCountry("");
    setGreen("");
    setRoastBean(null);
    goTo(0);
  }

  function chooseRoastBean(bean: RoastBeanChoice) {
    if (bean.liveLotKey !== liveLot) setLiveTaste(undefined);
    setRoastBean(bean);
    setGreen("");
    setReference(current => ({ ...current, lot: "" }));
    const details = profileDetails.current;
    if (details) {
      details.open = true;
      details.querySelector("summary")?.focus({ preventScroll: true });
      details.scrollIntoView({ block: "start" });
    }
  }

  const groups = (field: keyof typeof options, legend: string) => (
    <ChoiceGroup name={field} legend={legend} values={options[field]} value={answers[field]} onChange={(value) => answer(field, value)} />
  );

  if (!result) {
    return (
      <div ref={panel} className="mx-auto max-w-3xl scroll-mt-32 border border-usuzumi bg-kominka-white px-4 py-5 font-sans text-sumi sm:px-7 md:scroll-mt-40 md:py-7">
        <noscript><p className="mb-4">診断を使うには、ブラウザのJavaScriptを有効にしてください。</p></noscript>
        <ol aria-label="診断の進み具合" role="list" className="mb-6 grid grid-cols-3 gap-3">
          {steps.map(({ label }, i) => (
            <li key={label} aria-current={i === step ? "step" : undefined} className={`border-t-2 pt-2 text-sm text-karekusa-dark ${i === step ? "border-gold font-medium" : i < step ? "border-karekusa" : "border-usuzumi"}`}>
              <span aria-hidden="true" className="mr-1.5 tabular-nums">{i + 1}</span>{label}
            </li>
          ))}
        </ol>
        <h2 ref={heading} tabIndex={-1} className="mb-5 font-serif text-xl leading-relaxed font-light tracking-wider text-konsumi md:text-2xl">{question.title}</h2>
        {error && <p role="alert" className="mb-4 border-l-2 border-karekusa bg-tsuchikabe px-3 py-2">各項目で好みか「分からない」を選んでください。</p>}
        <div className="space-y-6">
          {step === 0 && (
            <>
              <div>
                <p className="mb-3 text-karekusa-dark">コーヒーで思いつかなければ、果物やお菓子の香りで選べます。</p>
                {groups("aroma", "思い浮かぶ香り")}
              </div>
            </>
          )}
          {step === 1 && <>{groups("acidity", "酸味")}{groups("body", "口あたり")}</>}
          {step === 2 && (
            <>
              {groups("drink", "飲み方")}
              {groups("avoid", "避けたい味や香り")}
              <details className="border-y border-usuzumi">
                <summary className={summaryClass}>贈り物・試飲メモ（任意）</summary>
                <ChoiceGroup name="mode" legend="誰のための一杯ですか？" values={audience} value={mode} onChange={(value) => setMode(value === "gift" ? "gift" : "self")} />
                <label className="mb-4 block font-medium">好きだった一杯・試飲メモ
                  <textarea rows={2} maxLength={280} value={memo} onChange={(e) => setMemo(e.target.value)} className={inputClass} placeholder="例　冷めても紅茶のような香りが残る一杯" />
                </label>
              </details>
            </>
          )}
        </div>
        <div className="mt-6 flex gap-3 border-t border-usuzumi pt-4">
          {step > 0 && <button type="button" className={secondary} onClick={() => goTo(step - 1)}>戻る</button>}
          <button type="button" className={`${primary} flex-1 sm:flex-none`} onClick={next}>{step === steps.length - 1 ? "豆と焙煎の提案を見る" : "次へ"}</button>
        </div>
      </div>
    );
  }

  const labels = [audience[mode], options.aroma[answers.aroma], options.acidity[answers.acidity], options.body[answers.body], options.drink[answers.drink]];
  const selectedCountry = lotName ? undefined : green || roastBean?.origin;
  const savedLotKey = roastBean?.liveLotKey ?? roastBean?.lotKey;
  const recorded = findRecordedBasis(answers, batch, selectedCountry ? roastCountryCode[selectedCountry] : "",
    lotName ? currentLot?.key : savedLotKey,liveQuery ? currentLiveTaste?.items ?? [] : undefined);
  const evidencePending = livePending || Boolean(lotName && !currentLot);
  const tasteConflict = recorded.status === "unmatched" && recorded.tasteConflict;
  const evidenceHold = evidencePending ? pendingEvidence : tasteConflict ? conflictingEvidence : null;
  const tasteConfirmed = !evidencePending && recorded.status === "ready" && recorded.tasteMatchCount > 0;
  const tastingDrink = tasteConfirmed && recorded.status === "ready" && recorded.tastingDrink
    ? recorded.tastingDrink === "milk" ? "ミルク入り" : options.drink[recorded.tastingDrink]
    : undefined;
  const tastingDrinkNotice = answers.drink === "unknown" && tastingDrink ? `試飲時の飲み方は「${tastingDrink}」です。` : "";
  const avoidAdvice = tasteConfirmed && answers.avoid === "bitter"
    ? "冷めたときの苦みや焦げっぽさも確かめます。"
    : result.avoid;
  const secondCrackTarget = result.key === "secondCrack";
  const namedLotComparison = recorded.status === "ready" && recorded.lotMatch === "named_lot_reference";
  const sameLotComparison = recorded.status === "ready" && recorded.lotMatch === "same_lot_reference";
  const nearbyLotComparison = recorded.status === "ready" && recorded.lotMatch === "nearby_lot_reference";
  const unassignedComparison = recorded.status === "ready" && recorded.lotMatch === "unassigned_batch_reference";
  const recordedLotWeight = recorded.status === "ready" && (recorded.lotMatch === "recorded_lot_weight" ||
    namedLotComparison && batch === null);
  const firstAction = evidenceHold?.firstAction ?? (tasteConfirmed ? "試飲済みの同じ豆・投入量の焙煎を起点にする"
    : namedLotComparison ? "今回の豆のロットと投入量を焙煎士と確認する"
    : nearbyLotComparison ? "同じ豆の近い投入量の記録を見て、当日の基準を決める"
    : sameLotComparison ? "同じ豆の実測を焙煎士と比べる"
    : unassignedComparison ? "同じ投入量の実測を見て、豆の状態を確かめる" : result.variable);
  const target = evidenceHold?.target ?? (tasteConfirmed ? "試飲した記録の仕上がりを目安に"
    : namedLotComparison ? "過去の記録を参考に、今回の豆を試飲して決める"
    : nearbyLotComparison ? "希望の投入量で試飲して仕上がりを決める"
    : unassignedComparison || sameLotComparison && !secondCrackTarget ? "試飲してから仕上がりを決める" : result.depth);
  const checkpoints = evidenceHold?.checkpoints ?? (tasteConfirmed ? [
    ["予熱・1ハゼまで", "試飲済みの記録を開き、当日の豆、投入量、機材が揃っているか確認する。"],
    ["1ハゼ後・取り出し", "1ハゼの実際の時刻、IBTS、進み方を見て、記録と比較する。"],
    ["冷却後・試飲", tastingDrinkNotice ? `${tastingDrinkNotice} 同じ飲み方で、香り・酸味・口あたりを確認する。` : "記録と同じ飲み方で、希望の香り・酸味・口あたりを確認する。"],
  ] : namedLotComparison ? [
    ["予熱・1ハゼまで", "今回の豆のロットと投入量を確認し、焙煎士と基準を決める。"],
    ["1ハゼ後・取り出し", "今回の豆の音・香り・焼き色を見て取り出しを判断する。"],
    ["冷却後・試飲", "普段の飲み方で、希望の香り・酸味・口あたりを確認する。"],
  ] : nearbyLotComparison ? [
    ["予熱・1ハゼまで", "近い投入量で焙煎した同じ豆の実測を見て、希望の投入量に合う基準を焙煎士と決める。"],
    ["1ハゼ後・取り出し", "当日の豆の音、温度の推移、焼き色を確認する。"],
    ["冷却後・試飲", "普段の飲み方で香り・酸味・厚みを確認する。"],
  ] : unassignedComparison ? [
    ["予熱・1ハゼまで", "同じ投入量の実測を見ながら、今回の豆の進み方と比べる。"],
    ["1ハゼ後・取り出し", "1ハゼ後の実測を目安に、豆の音・香り・焼き色から判断する。"],
    ["冷却後・試飲", "酸味の丸さ、甘い香り、厚みと苦みを比べる。"],
  ] : profileCheckpoints(result.key));
  const lotNotice = recorded.status === "taste" ? ""
    : roastBean && !lotName && !savedLotKey ? "この商品はRoastWorldの豆とまだ紐づいていません。"
    : !lotName && !savedLotKey ? ""
    : lotName && !currentLot ? "豆名を照合しています。"
    : lotName && !currentLot?.key ? "このブラウザでは豆名を照合できませんでした。"
    : recorded.status === "batch_required" ? "この豆の過去の実績は見つかりませんでした。"
    : recorded.lotMatch === "known_missing" ? (secondCrackTarget
      ? "この豆・投入量で2ハゼ開始を記録した実績は見つかりませんでした。"
      : "この豆を同じ投入量で焙煎した実績がありません。")
    : recorded.lotMatch === "not_found" ? (lotName
      ? "入力した豆名に一致する実績が見つかりませんでした。"
      : "選んだ豆と同じロットの過去の実績が見つかりませんでした。")
    : "";
  const liveUnavailable = liveQuery && currentLiveTaste?.items === null;
  const recordedCondition = evidencePending ? pendingEvidence.action
    : recorded.status === "ready"
    ? [
      recorded.lotMatch === "exact" ? `同じ豆・同じ投入量（${recorded.batch}g）の過去の実績です。`
        : namedLotComparison ? `豆名が一致する過去の${recorded.measuredBatch}gの記録です。今回の豆と同じロットかは未確認です。${batch === null
          ? "今回の投入量は未設定です。" : batch !== recorded.measuredBatch ? `今回の希望は${batch}gです。` : ""}`
        : recordedLotWeight ? `同じ豆を${recorded.measuredBatch}gで焙煎した実測です。今回の投入量は未設定です。${recorded.finishAligned
          ? "" : "希望に近い仕上げの実績が見つからなかったため、比較用に表示しています。"}`
        : nearbyLotComparison ? `同じ豆の比較用実測です。希望は${recorded.batch}g、実際に焙煎した量は${recorded.measuredBatch}gです。表示の時間・温度は${recorded.measuredBatch}gの記録です。`
        : sameLotComparison ? `同じ豆・同じ投入量（${recorded.batch}g）の比較用実測です。${secondCrackTarget
          ? "この条件では2ハゼ開始の記録を確認できないため、実測を基準に音と味を比べます。"
          : "希望する仕上がりでの実績がないため、焙煎士とこの記録を見て調整します。"}`
        : unassignedComparison ? `${recorded.measuredBatch}gで焙煎した実測1件です。この記録は豆のロットと試飲結果が未確認で、2ハゼ開始の記録もありません。`
        : `${recorded.batch}gで焙煎した別の豆の比較例です。`,
      lotNotice,
      liveUnavailable && "最新の試飲記録は取得できていません。",
      recorded.tasteMatchCount > 0 && `${answers.drink === "unknown" ? "香り・酸味・口あたりの回答に合う" : "同じ飲み方で試飲し、回答と一致した"}記録が${recorded.tasteMatchCount}件${liveQuery && recorded.tasteMatchCount === 20 ? "以上" : ""}あります。`,
      tastingDrinkNotice,
      recorded.tasteMatchCount >= 3 && "一致した記録の中で、予熱・1ハゼ後の時間・取り出し温度・重量減が中央値に近い実績を表示しています。",
      selectedCountry && recorded.lotMatch !== "exact" && !namedLotComparison && !sameLotComparison && !nearbyLotComparison && !recordedLotWeight && (recorded.matchedCountry
        ? "希望の生産国を揃えています。"
        : "希望の生産国で比較できる記録が足りません。"),
      recorded.bandCount === 1 && !sameLotComparison && "この仕上がりの実績は1件です。",
      recorded.sparseSecondCrackCount && `${recorded.measuredBatch}gで2ハゼ開始を記録した比較例は${recorded.sparseSecondCrackCount}件です。味は当日確認します。`,
      secondCrackTarget && tasteConfirmed && !recorded.secondCrackRecorded && "この焙煎は試飲済みです。2ハゼ開始の記録はありません。",
      recorded.lotMatch !== "exact" && !namedLotComparison && !sameLotComparison && !nearbyLotComparison && !recordedLotWeight && "豆・ロットが決まったら、焙煎士と同じ条件のプロファイルを確認してください。",
      secondCrackTarget && "時間と温度はこの実績の測定値です。当日の取り出しは、豆の音と焙煎の進み方で判断します。",
    ].filter(Boolean).join(" ")
    : recorded.status === "batch_required"
      ? [lotNotice, "同じ投入量の参考記録を探すには、今回の生豆の量を入力してください。"].filter(Boolean).join(" ")
    : tasteConflict ? conflictingEvidence.action
      : recorded.status === "unmatched" && liveUnavailable
      ? "最新の試飲記録は取得できていません。同じ豆・投入量の基準を焙煎士と確認します。"
      : recorded.status === "unmatched"
      ? `${recorded.batch}gで、${secondCrackTarget ? "2ハゼ開始を確認できる実績がありません。" : "希望する仕上がりの実績が足りません。"}${lotNotice} 同じ豆・投入量の基準を焙煎士と確認します。`
      : "香り・酸味・口あたりのどれを残したいか、試飲して選ぶと実績候補が出ます。";
  const referenceText = baselineInstruction({ lot: reference.lot.trim(), batch, reference: reference.reference.trim() });
  const instructions = [
    ["豆を選ぶ", result.bean],
    ["焙煎で試す", evidenceHold?.action ?? (tasteConfirmed ? `一致した実績を開き、当日の焙煎の進み方と比べます。${tastingDrinkNotice ? " " + tastingDrinkNotice : ""}`
      : namedLotComparison ? "豆名が一致する過去の記録を参考に、今回の豆と投入量に合う基準を決めます。"
      : nearbyLotComparison ? "希望の投入量で試し焼きし、比較記録を見ながら仕上がりを調整します。"
      : sameLotComparison ? "比較用の記録を見ながら、同じ豆・投入量でどこを調整するか焙煎士と決めます。" : unassignedComparison ? "同じ量の実測と当日の焙煎の進み方を比べ、取り出す位置は豆の状態と試飲で決めます。" : result.action)],
    ["飲んで確かめる", evidenceHold?.drinking ?? (tasteConfirmed
      ? "記録と同じ飲み方で、香り・酸味・口あたりを確かめます。"
      : `${result.check} ${result.serving}`)],
  ];

  const recordedTitle = recorded.status === "ready" && !evidencePending
    ? `RoastWorldの${recorded.lotMatch === "exact" ? "実測記録" : "比較記録"}　${recorded.measuredBatch}g・${recorded.direction}`
    : "";
  const noteFields = secondCrackTarget
    ? "1ハゼ開始、2ハゼ開始（聞こえた場合）、取り出しの時刻・IBTS、冷却後の焼き色、試飲結果"
    : "1ハゼ開始、取り出しの時刻・IBTS、冷却後の焼き色、試飲結果";

  function reportText(includeMeasurements = false) {
    const official = includeMeasurements && !evidenceHold && profileDetails.current?.open && referenceDetails.current?.open
      ? [aillioReference.title, aillioReference.scope, formatRows(aillioReference.rows), aillioReference.source].join("\n")
      : "";
    return [
      "三十日珈琲｜焙煎体験の提案",
      result?.title,
      labels.join(" / "),
      green && `生豆の希望　${countries[green].label}（当日確認）`,
      roastBean && `焙煎候補　${roastBean.name}（当日確認）`,
      memo.trim() && `試飲メモ　${memo.trim()}`,
      `最初に試すこと　${firstAction}`,
      `仕上がりの目安　${target}`,
      formatRows(instructions),
      result?.avoid,
      result?.tension,
      `焙煎プロファイル\n${formatRows(checkpoints)}`,
      includeMeasurements && recorded.status === "ready" && !evidencePending && [
        recordedTitle,
        recordedCondition, formatRows(recorded.rows),
        "ハゼと取り出し時の設定", formatRows(recorded.checkpointControls),
        "火力・排気・回転の記録", formatRows(recorded.controls),
      ].join("\n"),
      includeMeasurements && !evidenceHold && recorded.status !== "ready" && recordedCondition,
      `基準　${referenceText}`,
      reference.note.trim() ? `焙煎・試飲の記録　${reference.note.trim()}` : `記録欄　${noteFields}`,
      official,
    ].filter(Boolean).join("\n\n");
  }

  async function copy(includeMeasurements = false) {
    const text = reportText(includeMeasurements);
    try {
      await navigator.clipboard.writeText(text);
      setCopyState(includeMeasurements ? "withMeasurements" : "copied");
    } catch {
      setManualCopy(text);
      setCopyState("manual");
    }
  }

  return (
    <div ref={panel} className="mx-auto max-w-3xl scroll-mt-32 font-sans text-sumi md:scroll-mt-40">
      <header className="mb-6 border border-usuzumi border-t-2 border-t-gold bg-tsuchikabe p-4 sm:px-7 md:py-6">
        <h2 ref={heading} tabIndex={-1} className="mb-3 font-serif text-2xl leading-snug font-light tracking-wide text-balance text-konsumi md:text-3xl">{result.title}</h2>
        <ul aria-label="聞き取った好み" role="list" className="mb-4 flex flex-wrap gap-x-3 gap-y-1 text-sm text-karekusa-dark">
          {labels.map((label, i) => <li key={i} className="border-b border-usuzumi">{label}</li>)}
        </ul>
        {memo.trim() && <p className="mb-4 wrap-anywhere">試飲メモ　{memo.trim()}</p>}
        <div className="border-t border-karekusa/25 pt-4">
          <h3 className="text-base font-medium text-karekusa-dark">今回まず試すこと</h3>
          {secondCrackTarget && !tasteConfirmed && !evidenceHold && !nearbyLotComparison ? <>
            <p className="mt-1 font-serif text-xl leading-normal text-konsumi">{target}</p>
            <p className="mt-3 leading-relaxed">同じ豆・投入量で、香ばしさと酸味の丸さを飲み比べます。</p>
          </> : <>
            <p className="mt-1 font-serif text-xl leading-snug text-konsumi">{firstAction}</p>
            <p className="mt-2 leading-relaxed"><span className="mr-2 text-karekusa-dark">仕上がりの目安</span><strong className="font-medium">{target}</strong></p>
            <p className="mt-3 leading-relaxed" aria-live="polite">{instructions[1][1]}</p>
          </>}
        </div>
        <div className="mt-4 flex flex-wrap gap-2 max-[459px]:grid">
          <a href={`#${beanSectionId}`} className={primary}>体験や購入の豆を探す</a>
          <a href={`#${profileSectionId}`} onClick={() => { if (profileDetails.current) profileDetails.current.open = true; }} className={secondary}>焙煎士向けの詳細へ</a>
          <button type="button" onClick={() => void copy()} className={`${buttonBase} text-karekusa underline underline-offset-4`}>提案をコピー</button>
        </div>
        {copyState === "copied" && <p role="status" className="mt-2">提案をコピーしました。</p>}
      </header>
      <section aria-label="豆を探す" id={beanSectionId} className="scroll-mt-32 md:scroll-mt-40">
        <p className="mb-3 text-karekusa-dark">{result.bean}</p>
        <CoffeeSelection
          flavor={flavor ?? flavorFromAroma(answers.aroma)}
          onFlavor={setFlavor}
          country={country}
          onCountry={setCountry}
          green={{ value: green, onChange: value => {
            setGreen(value);
            setRoastBean(null);
            setReference(current => ({ ...current, lot: "" }));
          } }}
          onRoastBean={chooseRoastBean}
          acidity={answers.acidity}
          body={answers.body}
          avoid={answers.avoid}
        />
      </section>
      <section aria-label="試飲のポイント" className="mb-5 border-t border-usuzumi pt-4">
        <h3 className="mb-1 font-serif text-lg text-konsumi">飲み比べるときのポイント</h3>
        <p className="leading-relaxed">{instructions[2][1]}</p>
        {avoidAdvice && <p className="mt-2">{avoidAdvice}</p>}
        {result.tension && <p className="mt-2">{result.tension}</p>}
      </section>

      <details id={profileSectionId} ref={profileDetails} className="scroll-mt-32 border-t border-usuzumi md:scroll-mt-40">
        <summary className={summaryClass}>焙煎プロファイルを見る</summary>
        <ProfileTable caption="今回の焙煎で確認すること" label="基準からの進め方" rows={checkpoints} />
        <h3 className="mt-5 border-t border-usuzumi pt-4 font-serif text-lg text-konsumi">RoastWorldの参考記録</h3>
        {roastBean && <div className="mb-3 flex flex-wrap items-baseline gap-x-4">
          <p className="min-w-0 wrap-anywhere">焙煎候補　{roastBean.name}</p>
          <button type="button" className={`min-h-11 ${linkClass}`} onClick={() => setRoastBean(null)}>豆の選択を解除</button>
        </div>}
        <div className="mb-4 grid max-w-2xl gap-4 sm:grid-cols-2">
          <label>焙煎する生豆の量（g）
            <input ref={weightInput} type="number" min={1} step={1} inputMode="numeric" list={weightListId} value={reference.batch}
              onChange={(e) => {
                if (Number(e.target.value) !== batch) setLiveTaste(undefined);
                setReference({ ...reference, batch: e.target.value });
              }} className={inputClass} />
          </label>
          <label>RoastWorldの豆名（任意）
            <input type="text" maxLength={100} value={reference.lot} onChange={(e) => {
              setRoastBean(null);
              setGreen("");
              setReference({ ...reference, lot: e.target.value });
            }} className={inputClass} />
            <span className="mt-1 block text-sm text-karekusa-dark">豆名から過去の比較記録を探せます。</span>
          </label>
        </div>
        <datalist id={weightListId}>{(secondCrackTarget ? secondCrackBatches : recordedBatches).map(weight =>
          <option key={weight} value={weight}>{weight}gの記録あり</option>)}</datalist>
        <p className="mb-4 text-karekusa-dark" aria-live="polite">{recordedCondition}</p>
        {recordedLotWeight && !evidencePending && <button type="button" className={`${secondary} mb-4`}
          onClick={() => {
            setReference(current => ({ ...current, batch: String(recorded.measuredBatch) }));
            weightInput.current?.focus({ preventScroll: true });
          }}>
          記録と同じ{recorded.measuredBatch}gで照合する
        </button>}
        {recorded.status === "ready" && !evidencePending && <>
          <ProfileTable caption={recordedTitle} label="測定値" rows={recorded.rows} />
          <ProfileTable caption="ハゼと取り出し時の設定" label="火力・排気・回転" rows={recorded.checkpointControls} />
          <button type="button" onClick={() => void copy(true)} className={secondary}>実測付きでコピー</button>
          {copyState === "withMeasurements" && <p role="status" className="mt-2">実測を含めてコピーしました。</p>}
          <details className="mb-4 border-t border-usuzumi">
            <summary className={summaryClass}>火力・排気・回転の変化を見る</summary>
            <ProfileTable caption="実際に設定を変えた時刻" label="火力・排気・回転" rows={recorded.controls} />
          </details>
        </>}
        <details ref={referenceDetails} className="mb-4 border-t border-usuzumi">
          <summary className={summaryClass}>メーカー資料の数値例を見る</summary>
          <ProfileTable caption={aillioReference.title} label="設定・目安" rows={aillioReference.rows} />
          <p className="mb-2">{aillioReference.scope}</p>
          <a href={aillioReference.source} target="_blank" rel="noopener noreferrer" className={linkClass}>Aillioの公式レシピ</a>
        </details>
      </details>

      <details className="border-t border-usuzumi">
        <summary className={summaryClass}>焙煎士向けの作業メモ</summary>
        <p className="mb-4">同じ豆・同じ量・同じ機材の基準があれば、RoasTimeの名前などを控えられます。</p>
        <div className="grid gap-4">
          <label>基準プロファイル名（任意）<input type="text" maxLength={100} value={reference.reference} onChange={(e) => setReference({ ...reference, reference: e.target.value })} className={inputClass} /></label>
        </div>
        <p className="my-4 wrap-anywhere">{referenceText}</p>
        <p className="mb-4">次の比較に使う記録は、{noteFields}です。IBTSは赤外線で温度を測るセンサーです。</p>
        <label className="mb-5 block">焙煎・試飲の記録（任意）
          <textarea rows={3} maxLength={500} value={reference.note} onChange={(e) => setReference({ ...reference, note: e.target.value })} className={inputClass} placeholder="例　基準より少し浅め。紅茶の香りは残ったが、冷めると酸が強かった。" />
        </label>
      </details>

      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={() => printReport(reportText())} className={secondary}>印刷・PDF保存</button>
      </div>
      <div className="mt-2 flex flex-wrap gap-4">
        <button type="button" onClick={() => goTo(0)} className={`min-h-11 ${linkClass}`}>回答を見直す</button>
        <button type="button" onClick={restart} className={`min-h-11 ${linkClass}`}>はじめから</button>
      </div>
      {copyState === "manual" && <p role="status" className="mb-3">選択した文章を手動でコピーしてください。</p>}
      {copyState === "manual" && <label className="mb-4 block">コピー用テキスト<textarea readOnly rows={5} ref={manualText} value={manualCopy} className={inputClass} /></label>}

      <details className="mt-3 border-t border-usuzumi">
        <summary className={summaryClass}>診断の根拠と使い方</summary>
        <p className="mb-2">提案は一杯を試すための出発点です。香りはロットによって変わり、同じ焙煎でも淹れ方で印象は変わります。仕上げは焙煎士が実際の豆と機材を見て判断します。</p>
        <ul className="space-y-2">
          <li><a href="https://worldcoffeeresearch.org/resources/sensory-lexicon" target="_blank" rel="noopener noreferrer" className={linkClass}>コーヒーの香りと味の用語（World Coffee Research）</a></li>
          <li><a href="https://doi.org/10.3390/beverages6020029" target="_blank" rel="noopener noreferrer" className={linkClass}>焙煎色と時間が風味に与える影響</a></li>
          <li><a href="https://doi.org/10.3390/beverages6040070" target="_blank" rel="noopener noreferrer" className={linkClass}>焙煎色をそろえて仕上げ時間を比較した研究</a></li>
        </ul>
      </details>
    </div>
  );
}
