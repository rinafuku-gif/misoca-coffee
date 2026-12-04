const campaignKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-step)?$/;

export function reservationLineCampaign(value: unknown): string | undefined {
  return typeof value === "string" && campaignKeyPattern.test(value) ? value : undefined;
}
