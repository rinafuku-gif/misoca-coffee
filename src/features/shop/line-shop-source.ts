export const lineShopHeader = "x-misoca-line-shop";
const campaign = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function lineShopSource(value: unknown) {
  return typeof value === "string" && campaign.test(value) ? value : undefined;
}
