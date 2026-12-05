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
export type ReportCell = { dimension: string; sessions: number; users: number; outcomes?: number };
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
  if (group === "sessionCampaignName" || group === "campaignOutcomes") {
    if (input === "always") return input;
    return approvedCampaignParams(new URLSearchParams({
      utm_source:"line",utm_medium:"message",utm_campaign:input,
    })).has("utm_campaign") ? input : "その他";
  }
  if (group === "conversions") return ["purchase","booking_complete"].includes(input) ? input : "その他";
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

const funnelResponse = z.object({
  funnelTable:z.object({
    metricHeaders:z.array(z.object({name:z.string()})),
    rows:z.array(z.object({dimensionValues:z.array(value),metricValues:z.array(value)})).optional(),
  }),
});

async function readFunnel(range:DateRange, group:"funnel"|"bookingFunnel", bearer:string, send:typeof fetch) {
  const steps = group === "funnel"
    ? [["閲覧","page_view"],["商品を見た","view_item"],["カート","add_to_cart"],["購入手続き","begin_checkout"],["購入確定","purchase"]]
    : [["体験ページ","page_view"],["予約確定","booking_complete"]];
  const streamFilter={funnelFieldFilter:{fieldName:"streamId",stringFilter:{matchType:"EXACT",value:stream}}};
  const request = await send(`https://analyticsdata.googleapis.com/v1alpha/properties/${property}:runFunnelReport`,{
    method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(7000),
    headers:{authorization:"Bearer "+bearer,"content-type":"application/json"},
    body:JSON.stringify({dateRanges:[range],funnel:{isOpenFunnel:false,steps:steps.map(([name,eventName],index)=>({
      name, filterExpression:{andGroup:{expressions:[streamFilter,{funnelEventFilter:{eventName}},
        ...(group==="bookingFunnel" && index===0 ? [{funnelFieldFilter:{fieldName:"pagePath",stringFilter:{matchType:"EXACT",value:"/experience"}}}] : []),
      ]}},
    }))}}),
  });
  if (!request.ok) throw Error("GA_FUNNEL_UNAVAILABLE");
  const {funnelTable:table} = funnelResponse.parse(await request.json());
  const userIndex=table.metricHeaders.findIndex(header=>header.name==="activeUsers");
  if(userIndex<0) throw Error("GA_FUNNEL_INVALID");
  const funnel=(table.rows??[]).flatMap(row=>{
    const order=Number(/^([1-9])\./.exec(row.dimensionValues[0]?.value??"")?.[1]);
    const step=steps[order-1];
    return step ? [{ step:order,label:step[0],users:count(row.metricValues[userIndex]?.value) }] : [];
  }).sort((a,b)=>a.step-b.step);
  return {rows:[],thresholded:false,limited:false,funnel};
}

export function createSiteAnalyticsReader(token: () => Promise<string>, fetchReport: typeof fetch = fetch) {
  return async function read(range: DateRange, rawGroup: AnalyticsGroup) {
    const group = groupSchema.parse(rawGroup);
    if (!calendarDate.test(range.startDate) || !calendarDate.test(range.endDate) || range.startDate > range.endDate)
      throw Error("GA_DATE_RANGE_INVALID");
    const bearer = await token();
    if (!bearer) throw Error("GA_READER_UNAVAILABLE");
    if (group==="funnel" || group==="bookingFunnel") return readFunnel(range,group,bearer,fetchReport);
    const outcomeGroup=group==="campaignOutcomes" || group==="conversions";
    const streamFilter={ filter: { fieldName:"streamId",stringFilter:{matchType:"EXACT",value:stream} } };
    const response = await fetchReport(endpoint, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(7000),
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({
        dateRanges: [range], dimensions: group === "overview" ? [] : [{
          name:group==="campaignOutcomes" ? "sessionCampaignName" : group==="conversions" ? "eventName" : group,
        }],
        metrics: [{ name: "sessions" }, { name: "activeUsers" }, ...(outcomeGroup ? [{name:"eventCount"}] : [])],
        dimensionFilter: outcomeGroup ? {andGroup:{expressions:[streamFilter,{
          filter:{fieldName:"eventName",inListFilter:{values:["purchase","booking_complete"]}},
        }]}} : streamFilter,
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
        ...(outcomeGroup && {outcomes:count(row.metricValues[2]?.value)}),
      });
    }
    return {
      rows,
      thresholded: report.metadata?.subjectToThresholding === true,
      limited: report.metadata?.dataLossFromOtherRow === true,
    };
  };
}
