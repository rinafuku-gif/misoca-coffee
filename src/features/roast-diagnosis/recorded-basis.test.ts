import { describe, expect, it } from "vitest";
import data from "./recorded-basis.generated.json";
import { profileCheckpoints, recommendProfile } from "./profile.mjs";
import { archiveLotId, findRecordedBasis, normalizeRecordedLotName, recordedLotKey } from "./recorded-basis";
import { liveRecordedLotKey, liveTasteResponse } from "./live-tastings";

const request = { aroma: "nut", acidity: "low", body: "full", avoid: "none", drink: "black" };
const historicalLot = Object.entries(data.lots).find(([, lot]) => {
  const batch = (lot.batches as Record<string, {secondCrackProfile?:unknown;profiles:unknown[]}>)[500];
  return batch && !batch.secondCrackProfile && batch.profiles.some(Boolean);
});
const response = liveTasteResponse.parse({ items: [{
  aroma: ["nut"], acidity: "low", body: "full", offNotes: [], drink: "black",
  profile: {
    preheat: 210, duration: 520, turning: [65, 98], crack: [430, 198],
    drop: [520, 210.5], lossPercent: 14.2,
    controls: [[8, 2, 2, 9], [120, 7, 2, 9], [450, 4, 3, 9]],
  },
}] }).items;

describe("low acidity and full body", () => {
  it("lets the guest taste for the preferred aroma without assuming nuts or a darker roast", () => {
    const result = recommendProfile({ ...request, aroma: "unknown", avoid: "sharp" });
    expect(result.key).toBe("mellowBody");
    expect(result.bean).toContain("残したい香りを選びます");
    expect(result.action).toContain("同じ焙煎で抽出の濃さを変えて");
    expect(profileCheckpoints(result.key)[1][1]).toContain("基準の焼き色");
  });

  it("keeps cocoa as the requested aroma while avoiding a darker first trial", () => {
    const result = recommendProfile({ ...request, aroma: "cocoa", avoid: "bitter" });
    expect(result.key).toBe("mellowBody");
    expect(result.bean).toContain("カカオ");
    expect(result.avoid).toContain("深煎りを一次提案から外します");
  });

  it("retains a second-crack comparison when nut aroma, low acidity and full body are wanted", () => {
    expect(recommendProfile({ ...request, avoid: "sharp" }).key).toBe("secondCrack");
  });

  it("uses a measured same-lot cup with the requested cocoa aroma and no reported bitterness", () => {
    const result = findRecordedBasis({ ...request, aroma: "cocoa", avoid: "bitter" }, 500, "", "a".repeat(64), [
      { ...response[0], aroma: ["cocoa"], offNotes: ["bitter"] },
      { ...response[0], aroma: ["cocoa"] },
    ]);
    expect(result).toMatchObject({ status: "ready", lotMatch: "exact", tasteMatchCount: 1, comparisonOnly: false });
  });
});

describe("evidence ranking for a second-crack preference", () => {
  it("uses the matching cup even when the live record has no second-crack field", () => {
    expect(recommendProfile(request).key).toBe("secondCrack");
    const result = findRecordedBasis(request, 500, "", "a".repeat(64), response);
    expect(result).toMatchObject({ status: "ready", lotMatch: "exact", secondCrackRecorded: false,
      tasteMatchCount: 1, comparisonOnly: false, direction: "試飲で確認した候補" });
    if (result.status !== "ready") throw new Error("Expected a measured record");
    expect(result.rows).toContainEqual(["取り出し", "8:40 ／ IBTS 210.5℃"]);
    expect(result.rows.some(([name]) => name === "2ハゼ開始")).toBe(false);
    expect(result.checkpointControls).toEqual([
      ["1ハゼ時", "火力 P7・排気 F2・回転 D9（2:00から）"],
      ["取り出し直前", "火力 P4・排気 F3・回転 D9（7:30から）"],
    ]);
    expect(result.controls).toContainEqual(["7:30", "火力 P4・排気 F3・回転 D9"]);
  });

  it("prefers a confirmed matching cup with a measured second crack", () => {
    const unfinished = response[0];
    const marked = liveTasteResponse.parse({items:[{ ...unfinished, profile:{
      ...unfinished.profile, duration:545, secondCrack:[531.5,223.4], drop:[545,225.2],
    }}]}).items[0];
    const result = findRecordedBasis(request, 500, "", "a".repeat(64), [unfinished, marked]);
    expect(result).toMatchObject({status:"ready", lotMatch:"exact", secondCrackRecorded:true, tasteMatchCount:2});
    if (result.status !== "ready") throw new Error("Expected a measured record");
    expect(result.rows).toContainEqual(["2ハゼ開始", "8:51.5 ／ IBTS 223.4℃"]);
    expect(result.rows).toContainEqual(["1ハゼから取り出し", "1:55 ／ 焙煎時間の 21%"]);
    expect(result.rows).toContainEqual(["2ハゼから取り出し", "0:13.5"]);
    expect(result.checkpointControls).toContainEqual(["2ハゼ時", "火力 P4・排気 F3・回転 D9（7:30から）"]);
    const excluded = findRecordedBasis(request,500,"","a".repeat(64),[unfinished,{...marked,offNotes:["bitter"]}]);
    expect(excluded).toMatchObject({secondCrackRecorded:true, tasteMatchCount:2});
    const avoidingBitter = findRecordedBasis({...request,avoid:"bitter"},500,"","a".repeat(64),[unfinished,{...marked,offNotes:["bitter"]}]);
    expect(avoidingBitter).toMatchObject({secondCrackRecorded:false, tasteMatchCount:1});
  });

  it("uses the same lot and weight before a marked roast from another lot", () => {
    if (!historicalLot) throw new Error("Expected an unmarked historical reference");
    const result = findRecordedBasis(request, 500, "", historicalLot[0]);
    expect(result).toMatchObject({ status: "ready", lotMatch: "same_lot_reference",
      comparisonOnly: true, secondCrackRecorded: false, tasteMatchCount: 0 });
  });

  it("keeps the recorded event visible for a cross-lot comparison", () => {
    const result = findRecordedBasis(request, 250, "", "b".repeat(64));
    expect(result).toMatchObject({ status: "ready", lotMatch: "not_found",
      comparisonOnly: true, secondCrackRecorded: true, tasteMatchCount: 0 });
  });

  it.each([300, 600, 750])("shows the single measured second crack at %ig with its limited evidence", (batch) => {
    const result = findRecordedBasis(request, batch, "", "b".repeat(64));
    expect(result).toMatchObject({ status: "ready", batch, lotMatch: "not_found", comparisonOnly: true,
      secondCrackRecorded: true, tasteMatchCount: 0, sparseSecondCrackCount: 1 });
    expect(findRecordedBasis({ ...request, aroma:"floral", acidity:"bright", body:"light" }, batch, ""))
      .toMatchObject({ status:"unmatched", batch });
  });

  it("suppresses numeric recipes when same-condition tasting conflicts with the preference", () => {
    const conflicting = response.map(item => ({...item, body: "light" as const}));
    expect(findRecordedBasis(request, 500, "", "a".repeat(64), conflicting))
      .toMatchObject({ status: "unmatched", tasteConflict: true });
  });
});

describe("distinct measured second-crack comparisons", () => {
  it.each([[250, "0:11", "0:31"], [500, "0:01.5", "0:28.5"], [650, "0:13.5", "0:44"]])(
    "selects distinct measured roasts in the same %ig group based on preferred aroma",
    (batch, shorter, longer) => {
      const nut = findRecordedBasis(request, batch, "");
      const cocoa = findRecordedBasis({ ...request, aroma: "cocoa" }, batch, "");
      expect(nut).toMatchObject({ status: "ready", batch, comparisonOnly: true,
        direction: "2ハゼ開始後の時間が短めの実測", rows: expect.arrayContaining([["2ハゼから取り出し", shorter]]) });
      expect(cocoa).toMatchObject({ status: "ready", batch, comparisonOnly: true,
        direction: "2ハゼ開始後の時間が長めの実測", rows: expect.arrayContaining([["2ハゼから取り出し", longer]]) });
    },
  );
  it("keeps the only measured example when there is insufficient coverage to differentiate", () => {
    expect(findRecordedBasis({ ...request, aroma: "cocoa" }, 600, ""))
      .toMatchObject({ status: "ready", comparisonOnly: true, direction: "2ハゼ開始を記録",
        sparseSecondCrackCount: 1, rows: expect.arrayContaining([["2ハゼから取り出し", "0:35.5"]]) });
  });
  it("uses the matching tasted same-lot roast before a longer cross-lot example", () => {
    const sample: (typeof response)[number] = { ...response[0], aroma: ["cocoa"] };
    expect(findRecordedBasis({ ...request, aroma: "cocoa" }, 500, "", "a".repeat(64), [sample]))
      .toMatchObject({ status: "ready", lotMatch: "exact", tasteMatchCount: 1,
        direction: "試飲で確認した候補", secondCrackRecorded: false });
  });
});

describe("exact lot lookup for verified tasting requests", () => {
  it("resolves a unique archived name to the same bean ID used by live tasting", () => {
    const [nameKey, lotId] = Object.entries(data.lotNames)[0];
    expect(archiveLotId(nameKey)).toBe(lotId);
    expect(archiveLotId(lotId)).toBe(lotId);
    expect(archiveLotId("constructor")).toBeUndefined();
  });

  it("does not turn an unknown typed name into a live tasting lookup", async () => {
    expect(archiveLotId(await recordedLotKey(normalizeRecordedLotName("架空の豆　未登録")))).toBeUndefined();
  });
});

describe("operator-entered roast names", () => {
  it("keeps the 2024 Brazil profile as a reference when the current lot's ID has not been verified", async () => {
    const nameKey = await recordedLotKey("Brazil Premium Chocola");
    const archiveId = archiveLotId(nameKey);
    expect(archiveId).toBeTruthy();
    const reference = findRecordedBasis(request, 500, "", nameKey);
    const explicit = findRecordedBasis(request, 500, "", archiveId);
    expect(reference).toMatchObject({ status:"ready", lotMatch:"named_lot_reference",
      comparisonOnly:true, secondCrackRecorded:true, tasteMatchCount:0, measuredBatch:500 });
    expect(explicit).toMatchObject({status:"ready",lotMatch:"exact",comparisonOnly:false});
    if (reference.status !== "ready" || explicit.status !== "ready") throw new Error("Expected archived measurements");
    expect(reference.rows).toEqual(explicit.rows);
    expect(reference.controls).toEqual(explicit.controls);
    const fromNameOnly = findRecordedBasis(request, 500, "", nameKey, response);
    expect(fromNameOnly).toMatchObject({lotMatch:"named_lot_reference",tasteMatchCount:0});
    const fromVerifiedId = findRecordedBasis(request, 500, "", archiveId, response);
    expect(fromVerifiedId).toMatchObject({lotMatch:"exact",tasteMatchCount:1,secondCrackRecorded:false});
  });

  it("keeps the recorded charge separate from a missing or slightly different requested charge", async () => {
    const nameKey = await recordedLotKey("Brazil Premium Chocola");
    expect(findRecordedBasis(request, null, "", nameKey)).toMatchObject({
      status:"ready",lotMatch:"named_lot_reference",comparisonOnly:true,measuredBatch:500 });
    expect(findRecordedBasis(request, 510, "", nameKey)).toMatchObject({
      status:"ready",lotMatch:"named_lot_reference",comparisonOnly:true,batch:510,measuredBatch:500 });
  });
});

describe("same-lot references at nearby measured weights", () => {
  const lot = Object.entries(data.lots).find(([, value]) => {
    const byWeight = value.batches as Record<string, { secondCrackProfile?: unknown }>;
    return byWeight[500]?.secondCrackProfile && !byWeight[503] && !byWeight[525];
  });

  it("uses the real nearby roast and keeps its measured weight separate", () => {
    if (!lot) throw new Error("Missing a recorded 500g lot");
    const measured = findRecordedBasis(request, 500, "", lot[0]);
    const nearby = findRecordedBasis(request, 503, "", lot[0]);
    expect(measured).toMatchObject({ status:"ready", lotMatch:"exact", measuredBatch:500 });
    expect(nearby).toMatchObject({ status:"ready", lotMatch:"nearby_lot_reference", batch:503,
      measuredBatch:500, comparisonOnly:true, secondCrackRecorded:true, tasteMatchCount:0 });
    if (measured.status !== "ready" || nearby.status !== "ready") throw new Error("No measurements surfaced");
    expect(nearby.rows).toEqual(measured.rows);
    expect(nearby.controls).toEqual(measured.controls);
  });

  it("does not reuse a recipe outside the comparison range", () => {
    if (!lot) throw new Error("Missing a recorded 500g lot");
    expect(findRecordedBasis(request, 925, "", lot[0])).toMatchObject({ status:"unmatched", batch:925 });
  });
});

describe("choosing a recorded charge for the selected lot", () => {
  const lot = Object.entries(data.lots).find(([, value]) => {
    const byWeight = value.batches as Record<string, { secondCrackProfile?: unknown; profiles: unknown[] }>;
    return byWeight[500]?.secondCrackProfile && byWeight[510]?.profiles.some(Boolean) && !byWeight[510]?.secondCrackProfile;
  });

  it("uses the lot's real marked roast without assuming the user's batch", () => {
    if (!lot) throw new Error("Missing the recorded neighboring charges");
    const reference = findRecordedBasis(request, null, "", lot[0]);
    const exact = findRecordedBasis(request, 500, "", lot[0]);
    expect(reference).toMatchObject({ status:"ready", lotMatch:"recorded_lot_weight", measuredBatch:500,
      finishAligned:true, comparisonOnly:true, secondCrackRecorded:true, tasteMatchCount:0 });
    if (reference.status !== "ready" || exact.status !== "ready") throw new Error("Expected measured results");
    expect(reference.rows).toEqual(exact.rows);
    expect(reference.controls).toEqual(exact.controls);
  });

  it("prefers the same bean at 500g with a marked second crack over its unmarked 510g roast", () => {
    if (!lot) throw new Error("Missing the recorded neighboring charges");
    const result = findRecordedBasis(request, 510, "", lot[0]);
    expect(result).toMatchObject({ status:"ready", lotMatch:"nearby_lot_reference", batch:510,
      measuredBatch:500, finishAligned:true, comparisonOnly:true, secondCrackRecorded:true });
  });

  it("asks for a charge when there is no selected or matching lot", () => {
    expect(findRecordedBasis(request, null, "")).toEqual({ status:"batch_required" });
    expect(findRecordedBasis(request, null, "", "a".repeat(64))).toEqual({ status:"batch_required" });
  });
});

describe("one real unassigned 900g roast", () => {
  it("keeps the measured four-minute finish and controls as a comparison for a deep preference", () => {
    const result = findRecordedBasis(request, 900, "br");
    expect(result).toMatchObject({
      status:"ready", lotMatch:"unassigned_batch_reference", batch:900, measuredBatch:900, comparisonOnly:true,
      secondCrackRecorded:false, tasteMatchCount:0, sampleCount:1, finishAligned:false, matchedCountry:false,
      rows:expect.arrayContaining([
        ["予熱","290℃"],
        ["1ハゼ","8:26 ／ IBTS 200.7℃"],
        ["取り出し","12:26 ／ IBTS 230.4℃"],
        ["1ハゼから取り出し","4:00 ／ 焙煎時間の 32%"],
      ]),
      controls:expect.arrayContaining([["11:32","火力 P5・排気 F9・回転 D9"]]),
    });
    if (result.status !== "ready") throw new Error("Expected the measured record");
    expect(result.rows.some(([name]) => name.includes("2ハゼ"))).toBe(false);
  });

  it("does not extrapolate its measurements to another load or offer it for a bright, light cup", () => {
    expect(findRecordedBasis(request, 899, "br")).toMatchObject({status:"unmatched"});
    expect(findRecordedBasis({...request,aroma:"floral",acidity:"bright",body:"light"},900,"br"))
      .toMatchObject({status:"unmatched"});
    expect(findRecordedBasis(request,null,"br")).toMatchObject({status:"batch_required"});
  });

  it("lets verified same-lot tasting take precedence and keeps a real taste conflict visible", () => {
    const verified = findRecordedBasis(request,900,"br","a".repeat(64),response);
    expect(verified).toMatchObject({status:"ready",lotMatch:"exact",tasteMatchCount:1,comparisonOnly:false});
    const conflicting = response.map(tasting => ({...tasting,acidity:"bright" as const}));
    expect(findRecordedBasis(request,900,"br","a".repeat(64),conflicting))
      .toMatchObject({status:"unmatched",tasteConflict:true});
  });
});


describe("RoastWorld identification before linking Notion", () => {
  it("does not publish a tasting lookup key for the official unassigned-bean marker", async () => {
    expect(await liveRecordedLotKey("00000000-0000-0000-0000-000000000000")).toBeUndefined();
    expect(await liveRecordedLotKey("")).toBeUndefined();
    expect(await liveRecordedLotKey("00000000-0000-0000-0000-000000000001")).toMatch(/^[a-f0-9]{64}$/);
  });

  it("shows the historical Aricha's actual 650g as a named comparison without confirming the current lot", async () => {
    const nameKey = await recordedLotKey("エチオピア イルガチェフェ アリーチャ ナチュラル");
    const result = findRecordedBasis(request,650,"et",nameKey);
    expect(result).toMatchObject({status:"ready",lotMatch:"named_lot_reference",comparisonOnly:true,
      batch:650,measuredBatch:650,tasteMatchCount:0,secondCrackRecorded:false,
      rows:expect.arrayContaining([["1ハゼ","8:47 ／ IBTS 202.2℃"],["取り出し","9:38 ／ IBTS 208.7℃"]])});
  });
});
