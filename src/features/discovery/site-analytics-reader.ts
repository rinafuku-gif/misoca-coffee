import { z } from "zod";
import { approvedCampaignParams } from "./campaign-policy";
import { analyticsGroups, demographicGroups, type AnalyticsGroup } from "./site-analytics-dimensions";

const property = "420275234";
const stream = "14333106790";
const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`;
const calendarDate = /^\d{4}-\d{2}-\d{2}$/;
const value = z.object({ value: z.string().optional() });
const reportResponse = z.object({
  rows: z.array(z.object({ dimensionValues: z.array(value).optional(), metricValues: z.array(value) })).optional(),
  metadata: z.object({ subjectToThresholding: z.boolean().optional(), dataLossFromOtherRow: z.boolean().optional() }).optional(),
});

export type DateRange = { startDate: string; endDate: string };
export type ReportCell = { dimension: string; sessions: number; users: number };
const groupSchema = z.enum(analyticsGroups);

function safeDimension(group: AnalyticsGroup, input: string): string {
  if (group === "landingPage" || group === "pagePath") {
    const path = input.split(/[?#]/, 1)[0];
    if (/^\/shop\/(order|success|order-cancel|gift-ticket\/(line|use))(\/|$)/.test(path)
        || /^\/experience\/(cancel|preparation|reservation-complete)(\/|$)/.test(path)) return "非公開";
    return /^\/[a-z0-9/-]{0,100}$/.test(path) ? path : "不明";
  }
  if (group === "date") return /^\d{8}$/.test(input) ? input : "不明";
  if (group === "overview") return "全体";
  if (group === "sessionCampaignName") {
    if (input === "always") return input;
    return approvedCampaignParams(new URLSearchParams({
      utm_source:"line",utm_medium:"message",utm_campaign:input,
    })).has("utm_campaign") ? input : "その他";
  }
  if (group === "sessionSourceMedium") {
    return /^[a-z0-9._ ()/-]{1,96}$/i.test(input) && !input.includes("//") ? input : "その他";
  }
  return /^[\p{L}\p{N} ()._-]{1,80}$/u.test(input) ? input : "不明";
}

function count(input?: string): number {
  const parsed = Number(input);
  if (typeof input !== "string" || !/^\d+$/.test(input) || !Number.isSafeInteger(parsed)) throw Error("GA_REPORT_INVALID");
  return parsed;
}

export function createSiteAnalyticsReader(token: () => Promise<string>, fetchReport: typeof fetch = fetch) {
  return async function read(range: DateRange, rawGroup: AnalyticsGroup) {
    const group = groupSchema.parse(rawGroup);
    if (!calendarDate.test(range.startDate) || !calendarDate.test(range.endDate) || range.startDate > range.endDate)
      throw Error("GA_DATE_RANGE_INVALID");
    const bearer = await token();
    if (!bearer) throw Error("GA_READER_UNAVAILABLE");
    const response = await fetchReport(endpoint, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(7000),
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({
        dateRanges: [range], dimensions: group === "overview" ? [] : [{ name: group }],
        metrics: [{ name: "sessions" }, { name: "activeUsers" }],
        dimensionFilter: { filter: { fieldName: "streamId", stringFilter: { matchType: "EXACT", value: stream } } },
        limit: 100,
      }),
    });
    if (!response.ok) throw Error("GA_REPORT_UNAVAILABLE");
    const report = reportResponse.parse(await response.json());
    const rows: ReportCell[] = [];
    for (const row of report.rows ?? []) {
      const users = count(row.metricValues[1]?.value);
      if ((group === "city" || group === "region" || demographicGroups.includes(group)) && users < 10) continue;
      rows.push({
        dimension: safeDimension(group, row.dimensionValues?.[0]?.value ?? ""),
        sessions: count(row.metricValues[0]?.value), users,
      });
    }
    return {
      rows,
      thresholded: report.metadata?.subjectToThresholding === true,
      limited: report.metadata?.dataLossFromOtherRow === true,
    };
  };
}
