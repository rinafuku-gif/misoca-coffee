import { beanPageId, type BeanDisplay } from "@/features/shop/bean-display";
import { readBeanDisplays } from "@/features/shop/bean-display-server";
import { catalogSchema, type Catalog } from "@/features/shop/purchase-catalog";
import { handleExperienceStockCatalog } from "@/features/shop/purchase-route";
import { experienceBeanSchema, type ExperienceBeans } from "./experience-beans";

const catalogPath = "/api/ec/purchase/catalog";

/** Use the stock signal from before an online-only order deadline zeros the purchasing limit. */
export async function readExperienceStock(
  loadCatalog: (offset: number) => Promise<Catalog>,
  loadDisplays: () => Promise<readonly BeanDisplay[]>,
): Promise<ExperienceBeans> {
  const displays = new Map((await loadDisplays().catch(() => [])).map(item => [item.id, item]));
  const items: ExperienceBeans["items"] = [];
  const seen = new Set<string>();
  let offset = 0;

  for (let page = 0; page < 8; page++) {
    const catalog = await loadCatalog(offset);
    for (const product of catalog.items) {
      const id = beanPageId(product.skuId);
      if (!id || product.kind !== "physical" || seen.has(id)) continue;
      if (product.experienceAvailable === undefined) throw new Error("EXPERIENCE_STOCK_UNAVAILABLE");
      seen.add(id);
      if (!product.experienceAvailable) continue;
      const display = displays.get(id);
      items.push(experienceBeanSchema.parse({
        name: product.name.trim().slice(0, 250),
        origin: (product.publication?.content.origin || display?.origin || "").slice(0, 100),
        flavor: (display?.flavor || "").slice(0, 200),
        roastWorldLotKey: display?.roastWorldLotKey,
        roastWorldLiveLotKey: display?.roastWorldLiveLotKey,
      }));
    }
    if (catalog.nextOffset === null) return { configured: true, items };
    if (catalog.nextOffset <= offset) throw new Error("EXPERIENCE_STOCK_UNAVAILABLE");
    offset = catalog.nextOffset;
  }
  throw new Error("EXPERIENCE_STOCK_UNAVAILABLE");
}

export function readExperienceStockForRequest(request: Request) {
  const url = new URL(catalogPath, request.url);
  const headers = new Headers({ origin: url.origin, "content-type": "application/json" });
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) headers.set("x-forwarded-for", forwarded);
  return readExperienceStock(async offset => {
    const response = await handleExperienceStockCatalog(new Request(url, {
      method: "POST", headers, body: JSON.stringify({ offset }),
    }));
    if (!response.ok) throw new Error("EXPERIENCE_STOCK_UNAVAILABLE");
    return catalogSchema.parse(await response.json());
  }, readBeanDisplays);
}
