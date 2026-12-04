import { z } from "zod";
import { maxBeanGrams, roastBatchSchema } from "./roast-batch";
import { buyerProductPublicationSchema } from "./product-publication-view";
import { catalogDeliveryMethodsSchema } from "./receiving-method";
import { catalogReceptionSchema } from "./reception-notice";
import { productCardSettingsSchema } from "./product-card-settings";
import { lineShopHeader, lineShopSource } from "./line-shop-source";

/** The purchase catalog (`/api/ec/purchase/catalog`): what can be bought and for how
 * much. One reading for every screen that lists products (the shop and the home
 * page), so the request, the checks and the prices are never written twice. */
export const catalogProductSchema = z.object({ skuId: z.string(), name: z.string(), unit: z.string(), unitPrice: z.number().int().nonnegative(), kind: z.enum(["physical", "gift"]), maxQuantity: z.number().int().min(0).max(20), maxGrams: z.number().int().min(0).max(maxBeanGrams).multipleOf(100).optional(), experienceAvailable: z.boolean().optional(), publication: buyerProductPublicationSchema.optional() }).strict();
// deliveryMethods: present only when the management side offers receiving methods. Absent, or not in the agreed
// shape = shipping only, as before (it never fails the catalog). reception: present only when the reception
// switch is open AND the site asked for it. Absent, or not in the agreed shape, keeps the fixed sentence (G-4).
// Neither ever fails the catalog itself. Every other field is checked as strictly as before.
export const catalogSchema = z.object({ items: z.array(catalogProductSchema.extend({ merchandising: productCardSettingsSchema.optional().catch(undefined) })).max(50), nextOffset: z.number().int().nonnegative().nullable(), acceptingOrders: z.boolean(), deliveryMethods: catalogDeliveryMethodsSchema, reception: catalogReceptionSchema, roastBatch: roastBatchSchema.nullable().optional(),
  roastingGiftSku: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional() }).strict();
export type Catalog = z.infer<typeof catalogSchema>;
export type CatalogProduct = z.infer<typeof catalogProductSchema>;

export function roastingGiftProduct(catalog: Catalog): CatalogProduct | undefined {
  if (!catalog.roastingGiftSku || !catalog.acceptingOrders) return undefined;
  return catalog.items.find(item => item.skuId === catalog.roastingGiftSku && item.kind === "gift" && item.unitPrice === 8800 && item.maxQuantity > 0);
}

/** One request to the purchase routes (same options everywhere). 429 = PURCHASE_BUSY. */
export async function postPurchase(action: string, body: unknown, campaign?: string) {
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const source = action === "checkout" && lineShopSource(campaign);
    const headers = { "content-type": "application/json", ...(source ? { [lineShopHeader]: source } : {}) };
    const response = await fetch(`/api/ec/purchase/${action}`, { method: "POST", headers, credentials: "omit", cache: "no-store", body: JSON.stringify(body), signal: controller.signal });
    if (response.status === 429) {
      await response.body?.cancel();
      throw new Error("PURCHASE_BUSY");
    }
    return { ok: response.ok, body: await response.json() };
  } finally { clearTimeout(timer); }
}

/** One page of the catalog, checked. Defaults to the first page. */
export async function readPurchaseCatalog(offset?: number): Promise<Catalog> {
  const result = await postPurchase("catalog", offset === undefined ? {} : { offset });
  if (!result.ok) throw new Error("CATALOG_UNAVAILABLE");
  return catalogSchema.parse(result.body);
}

/** At most four pages per search. The last offset is retained for the normal
 * shop's pagination. A product link can stop as soon as the requested SKU appears. */
export async function readMoreCatalogPages(initial: Catalog, targetSku?: string): Promise<Catalog> {
  let catalog = initial;
  const items = new Map(initial.items.map((item) => [item.skuId, item]));
  let offset = 0;
  for (let page = 1; page < 4 && catalog.acceptingOrders; page++) {
    if (targetSku && items.has(targetSku)) break;
    if (catalog.nextOffset === null || catalog.nextOffset <= offset) break;
    offset = catalog.nextOffset;
    catalog = await readPurchaseCatalog(offset);
    for (const item of catalog.items) items.set(item.skuId, item);
  }
  return { ...catalog, items: [...items.values()] };
}
