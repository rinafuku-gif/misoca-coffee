const channels = new Set([
  "line/message", "line/richmenu", "instagram/social-post", "instagram/social-story",
  "instagram/profile", "email/email", "site/notice", "flyer/qr", "card/qr",
]);
const hyphenated = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const datedCampaign = /^[a-z0-9]+(?:-[a-z0-9]+)*-20\d{6}$/;

export function approvedCampaignParams(query: URLSearchParams): URLSearchParams {
  const filtered = new URLSearchParams();
  const keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
  if (keys.some(key => query.getAll(key).length > 1)) return filtered;
  const source = query.get("utm_source");
  const medium = query.get("utm_medium");
  const campaign = query.get("utm_campaign");
  const content = query.get("utm_content");
  if (!source || !medium || !campaign || !channels.has(source + "/" + medium) || campaign.length > 64) return filtered;
  if (source === "instagram" && medium === "profile" ? campaign !== "always" : !datedCampaign.test(campaign)) return filtered;
  filtered.set("utm_source", source);
  filtered.set("utm_medium", medium);
  filtered.set("utm_campaign", campaign);
  if (content && content.length <= 48 && hyphenated.test(content)) filtered.set("utm_content", content);
  return filtered;
}
