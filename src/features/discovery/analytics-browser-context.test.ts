import { expect, it } from "vitest";
import { analyticsBrowserContext } from "./analytics-browser-context";

it("reads only the GA client and session numbers",()=>{
  for(const session of ["GS1.1.1760000000.5.1","GS2.1.s1760000000$o5$g1"]){
    expect(analyticsBrowserContext("_ga=GA1.1.12345.13579; _ga_SAMPLE="+session+"; email=private@example.invalid","G-SAMPLE"))
      .toEqual({clientId:"12345.13579",sessionId:1760000000});
  }
  expect(analyticsBrowserContext("_ga=user@mail.invalid; _ga_SAMPLE=GS2.1.s1760000000","G-SAMPLE")).toBeNull();
  expect(analyticsBrowserContext("_ga=GA1.1.12345.13579","G-SAMPLE")).toBeNull();
});
