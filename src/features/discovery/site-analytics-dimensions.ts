export const analyticsGroups = [
  "overview", "date", "sessionSourceMedium", "sessionCampaignName", "deviceCategory",
  "newVsReturning", "landingPage", "pagePath", "region", "city", "userAgeBracket", "userGender", "brandingInterest",
] as const;

export type AnalyticsGroup = (typeof analyticsGroups)[number];
export const demographicGroups: readonly AnalyticsGroup[] = ["userAgeBracket","userGender","brandingInterest"];
