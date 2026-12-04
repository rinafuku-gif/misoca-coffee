import { afterEach, describe, expect, it, vi } from "vitest";
import { findRecordedBasis } from "./recorded-basis";
import { liveTasteResponse } from "./live-tastings";
import { GET } from "@/app/api/roast-diagnosis/tastings/route";

const key = "a".repeat(64);
const path = "https://misocacoffee.com/api/roast-diagnosis/tastings";
const payload = {items:[{drink:"black",aroma:["cocoa"],acidity:"low",body:"full",offNotes:[],
  profile:{preheat:240,duration:550,turning:[70,106],crack:[470,204],drop:[550,216],lossPercent:14.6,
    controls:[[0,7,2,9],[100,6,2,9],[400,5,3,9]]}}]};
const valid = "?lot="+key+"&batch=500&drink=black";
const preferences = "&aroma=cocoa&acidity=low&body=full&avoid=bitter";
afterEach(()=>vi.unstubAllGlobals());
describe("公開診断の試飲候補",()=>{
  it("豆・投入量・飲み方だけを固定した接続先に送り、試飲の要約をキャッシュしない", async()=>{
    const fetch = vi.fn(async()=>Response.json(payload));
    vi.stubGlobal("fetch",fetch);
    const response=await GET(new Request(path+valid));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual(payload);
    expect(fetch).toHaveBeenCalledWith("https://misoca-management.misocacoffee.workers.dev/api/roast-diagnosis/tastings"+valid,
      expect.objectContaining({redirect:"error",cache:"no-store"}));
  });
  it("追加・重複項目と焙煎機の範囲外の重量は接続先に送らない", async()=>{
    const fetch=vi.fn(); vi.stubGlobal("fetch",fetch);
    for (const url of [valid+"&name=fixture",valid+"&drink=milk",valid.replace("500","1200"),valid+"&aroma=cocoa",
      valid+preferences+"&avoid=none",valid+preferences.replace("cocoa","free-text")]) {
      expect((await GET(new Request(path+url))).status).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it("好みの選択肢を全て揃えて検索に渡す", async()=>{
    const fetch = vi.fn(async()=>Response.json(payload));
    vi.stubGlobal("fetch",fetch);
    const response=await GET(new Request(path+valid+preferences));
    expect(response.status).toBe(200);
    expect(fetch).toHaveBeenCalledWith("https://misoca-management.misocacoffee.workers.dev/api/roast-diagnosis/tastings"+valid+preferences,
      expect.objectContaining({redirect:"error",cache:"no-store"}));
  });
  it("2ハゼの計測点を新しい画面だけに渡し、旧版の応答形式を保つ", async()=>{
    const marked = {items:[{...payload.items[0],profile:{...payload.items[0].profile,secondCrack:[540.5,215]}}]};
    const fetch=vi.fn(async()=>Response.json(marked));
    vi.stubGlobal("fetch",fetch);
    const markedResponse=await GET(new Request(path+valid,{headers:{"X-Misoca-Roast-Measurement":"2"}}));
    expect(await markedResponse.json()).toEqual(marked);
    expect(fetch.mock.calls).toEqual([[
      "https://misoca-management.misocacoffee.workers.dev/api/roast-diagnosis/tastings"+valid,
      expect.objectContaining({headers:{"X-Misoca-Roast-Measurement":"2"}}),
    ]]);
    const legacyResponse=await GET(new Request(path+valid));
    expect(await legacyResponse.json()).toEqual(payload);
    expect(fetch).toHaveBeenLastCalledWith(expect.any(String),expect.not.objectContaining({headers:expect.anything()}));
  });
  it("2ハゼの計測点が1ハゼより前か取り出し後なら公開しない", async()=>{
    const incomplete = [470,551].map(at=>({items:[{
      ...payload.items[0],profile:{...payload.items[0].profile,secondCrack:[at,215]},
    }]}));
    const fetch=vi.fn().mockResolvedValueOnce(Response.json(incomplete[0])).mockResolvedValueOnce(Response.json(incomplete[1]));
    vi.stubGlobal("fetch",fetch);
    for (const _ of incomplete) {
      expect((await GET(new Request(path+valid,{headers:{"X-Misoca-Roast-Measurement":"2"}}))).status).toBe(503);
    }
  });
  const highCharge = valid.replace("batch=500","batch=900") + preferences;
  const roastAt = (preheat: number) => ({items:[{...payload.items[0],profile:{...payload.items[0].profile,
    preheat,duration:640,crack:[450,204],secondCrack:[625,228],drop:[640,232]}}]});
  it.each([280,300,310])("900g・予熱%i℃の試飲を同一ロットの診断候補にできる", async(preheat)=>{
    const measured=roastAt(preheat);
    vi.stubGlobal("fetch",vi.fn(async()=>Response.json(measured)));
    const http=await GET(new Request(path+highCharge,{headers:{"X-Misoca-Roast-Measurement":"2;finish=second-crack"}}));
    expect(http.status).toBe(200);
    const result=await http.json();
    expect(result).toEqual(measured);
    const answers={aroma:"cocoa",acidity:"low",body:"full",avoid:"none",drink:"black"};
    expect(findRecordedBasis(answers,900,"",key,liveTasteResponse.parse(result).items))
      .toMatchObject({status:"ready",lotMatch:"exact",comparisonOnly:false,secondCrackRecorded:true,rows:expect.arrayContaining([
        ["予熱",preheat+"℃"],["1ハゼから取り出し","3:10 ／ 焙煎時間の 30%"],["2ハゼから取り出し","0:15"],
      ])});
  });
  it("予熱が310℃を超えるか、予熱以外の温度が従来の範囲を超えると除外する", async()=>{
    const invalidDrop=roastAt(300);
    invalidDrop.items[0].profile.drop=[640,281];
    vi.stubGlobal("fetch",vi.fn()
      .mockResolvedValueOnce(Response.json(roastAt(310.1))).mockResolvedValueOnce(Response.json(invalidDrop)));
    for (let i=0;i<2;i++) {
      expect((await GET(new Request(path+highCharge,{headers:{"X-Misoca-Roast-Measurement":"2"}}))).status).toBe(503);
    }
  });
  it("別の飲み方や識別情報を含んだ応答を公開しない", async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({items:[{...payload.items[0],drink:"milk"}]}))
      .mockResolvedValueOnce(Response.json({items:[{...payload.items[0],roastId:"private"}]}));
    vi.stubGlobal("fetch",fetch);
    for (let i=0;i<2;i++) expect((await GET(new Request(path+valid))).status).toBe(503);
  });
});

describe("飲み方が未定の試飲照合", () => {
  const milk = {...payload.items[0], drink:"milk" as const};
  const black = {...payload.items[0], aroma:["berry" as const], acidity:"bright" as const, body:"light" as const,
    profile:{...payload.items[0].profile, duration:530, drop:[530,210]}};
  const request = valid.replace("drink=black","drink=unknown") + preferences;

  it("選んだ豆と重量で各飲み方を照合し、実際の飲み方を返す", async () => {
    const fetch = vi.fn(async () => Response.json({items:[milk,black]}));
    vi.stubGlobal("fetch",fetch);
    const http = await GET(new Request(path+request));
    expect(http.status).toBe(200);
    expect(fetch).toHaveBeenCalledWith("https://misoca-management.misocacoffee.workers.dev/api/roast-diagnosis/tastings"+request,
      expect.objectContaining({cache:"no-store"}));
    const {items} = liveTasteResponse.parse(await http.json());
    const answers = {aroma:"cocoa",acidity:"low",body:"full",avoid:"none",drink:"unknown"};
    expect(findRecordedBasis(answers,500,"",key,items)).toMatchObject({
      status:"ready",comparisonOnly:false,tastingDrink:"milk",tasteMatchCount:1,
      rows:expect.arrayContaining([["取り出し","9:10 ／ IBTS 216.0℃"]]),
    });
    expect(findRecordedBasis({...answers,aroma:"berry",acidity:"bright",body:"light"},500,"",key,items)).toMatchObject({
      status:"ready",comparisonOnly:false,tastingDrink:"black",tasteMatchCount:1,
      rows:expect.arrayContaining([["取り出し","8:50 ／ IBTS 210.0℃"]]),
    });
    expect(findRecordedBasis(answers,500,"",key,[{...items[0],offNotes:["bitter"]},items[1]])).toMatchObject({ status:"ready",tastingDrink:"milk" });
    expect(findRecordedBasis({...answers,avoid:"bitter"},500,"",key,[{...items[0],offNotes:["bitter"]},items[1]]))
      .toMatchObject({status:"unmatched",tasteConflict:true});
  });

  it("応答の飲み方は実際に記録できる値だけを受け付ける", async () => {
    vi.stubGlobal("fetch",vi.fn(async () => Response.json({items:[{...milk,drink:"unknown"}]})));
    expect((await GET(new Request(path+request))).status).toBe(503);
  });
});
