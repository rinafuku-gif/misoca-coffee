import { describe, expect, it } from "vitest";
import { approvedCampaignParams } from "./campaign-policy";

const base = "utm_source=line&utm_medium=richmenu";
const pick = (suffix: string) => Object.fromEntries(approvedCampaignParams(new URLSearchParams(base + "&" + suffix)));

describe("catalogued campaign tags", () => {
  it("keeps only approved tags and never passes a supplied URL parameter", () => {
    expect(pick("utm_campaign=roast-batch-20261209&utm_content=richmenu-shop&ticket=private")).toEqual({
      utm_source: "line", utm_medium: "richmenu", utm_campaign: "roast-batch-20261209", utm_content: "richmenu-shop",
    });
    expect(pick("utm_campaign=roast-batch-20261209&utm_content=name-that-looks-valid")).not.toHaveProperty("utm_content");
  });

  it("rejects unknown topic fits, impossible dates and duplicate parameters", () => {
    expect(pick("utm_campaign=name-that-looks-valid-20261209")).toEqual({});
    expect(pick("utm_campaign=roast-batch-20260230")).toEqual({});
    expect(pick("utm_campaign=roast-batch-20261209&utm_source=line")).toEqual({});
  });
});
