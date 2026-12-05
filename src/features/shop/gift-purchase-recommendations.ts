import { beanPageId, joinCatalogWithDisplay, type BeanDisplay } from "./bean-display";
import type { Catalog } from "./purchase-catalog";

export function giftPurchaseRecommendations(catalog: Catalog, displays: readonly BeanDisplay[]) {
  if (!catalog.acceptingOrders) return [];
  const displayOrder = new Map(displays.map((display, index) => [display.id, index]));
  const priority = (item: Catalog["items"][number]) =>
    item.merchandising?.badge === "recommended" ? 0 : item.merchandising?.badge === "new" ? 1 : 2;
  const items = catalog.items.filter(item => item.kind === "physical" && item.maxQuantity > 0 && beanPageId(item.skuId));
  return joinCatalogWithDisplay(items.sort((a, b) =>
    priority(a) - priority(b) ||
    (displayOrder.get(beanPageId(a.skuId) ?? "") ?? Infinity) - (displayOrder.get(beanPageId(b.skuId) ?? "") ?? Infinity) ||
    a.skuId.localeCompare(b.skuId)
  ).slice(0, 3), displays);
}
