export const campaignPlacements: Record<string, readonly string[]> = {
  "line/message": [],
  "line/richmenu": ["richmenu-shop", "richmenu-experience"],
  "instagram/social-post": ["feed-1"],
  "instagram/social-story": [],
  "instagram/profile": [],
  "email/email": ["booking-confirmation", "booking-reminder", "ticket"],
  "site/notice": [],
  "flyer/qr": ["qr-mise"],
  "card/qr": [],
};
export const campaignTopics = ["roast-batch", "roasting-experience", "roasting-gift", "store-news", "seasonal-coffee"] as const;
const topics = new Set<string>(campaignTopics);

function allowedDatedCampaign(campaign: string): boolean {
  const match = /^([a-z0-9-]+)-(20[0-9]{2})([0-9]{2})([0-9]{2})$/.exec(campaign);
  if (!match || !topics.has(match[1])) return false;
  const [, , year, month, day] = match;
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === `${year}-${month}-${day}`;
}

export function approvedCampaignParams(query: URLSearchParams): URLSearchParams {
  const filtered = new URLSearchParams();
  const keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
  if (keys.some(key => query.getAll(key).length > 1)) return filtered;
  const source = query.get("utm_source");
  const medium = query.get("utm_medium");
  const campaign = query.get("utm_campaign");
  const content = query.get("utm_content");
  if (!source || !medium || !campaign) return filtered;
  const placement = source + "/" + medium;
  if (!Object.hasOwn(campaignPlacements, placement)) return filtered;
  if (source === "instagram" && medium === "profile" ? campaign !== "always" : !allowedDatedCampaign(campaign)) return filtered;
  filtered.set("utm_source", source);
  filtered.set("utm_medium", medium);
  filtered.set("utm_campaign", campaign);
  if (content && campaignPlacements[placement].includes(content)) filtered.set("utm_content", content);
  return filtered;
}

export function buildCampaignLink(destination: "/experience" | "/shop" | "/shop/gift-ticket", placement: string,
  topic: string, day: string, content: string) {
  if (!["/experience","/shop","/shop/gift-ticket"].includes(destination) || !/^20\d{2}-\d{2}-\d{2}$/.test(day)) return null;
  const [utm_source,utm_medium] = placement.split("/");
  const utm_campaign = placement === "instagram/profile" ? "always" : topic+"-"+day.replaceAll("-","");
  const params = approvedCampaignParams(new URLSearchParams({utm_source,utm_medium,utm_campaign,utm_content:content}));
  return params.size ? "https://misocacoffee.com"+destination+"?"+params.toString() : null;
}
