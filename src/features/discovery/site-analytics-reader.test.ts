import { describe, expect, it, vi } from "vitest";
import { createSiteAnalyticsReader } from "./site-analytics-reader";

const range = { startDate: "2026-11-29", endDate: "2026-12-05" };
function api(...rows: [string,string,string][]) {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json({
    rows: rows.map(([dimension, sessions, users]) => ({
      dimensionValues: [{ value: dimension }], metricValues: [{ value: sessions }, { value: users }],
    })), metadata: { subjectToThresholding: true },
  }));
}
describe("GA4 site reports", () => {
  it("limits requests to the verified property and stream, and strips URL suffixes", async () => {
    const fetcher = api(["/experience?do-not-print#proof", "20", "10"]);
    const read = createSiteAnalyticsReader(async () => "fixture", fetcher);
    expect(await read(range, "landingPage")).toEqual({ rows: [{ dimension: "/experience", sessions: 20, users: 10 }], thresholded: true, limited: false });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toContain("properties/420275234:runReport");
    expect(JSON.parse(String(init?.body)).dimensionFilter.filter.stringFilter.value).toBe("14333106790");
  });

  it("suppresses small geographic counts and rejects unavailable authorization", async () => {
    const read = createSiteAnalyticsReader(async () => "fixture", api(["Tokyo", "8", "7"], ["Kyoto", "20", "13"]));
    expect((await read(range, "city")).rows.map(r => r.dimension)).toEqual(["Kyoto"]);
    await expect(createSiteAnalyticsReader(async () => "", api())(range, "date")).rejects.toThrow("GA_READER_UNAVAILABLE");
  });
});
