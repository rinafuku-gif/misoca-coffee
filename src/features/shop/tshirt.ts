import { z } from "zod";

export const tshirtSizes = { 大人: ["S", "M", "L", "XL"], キッズ: ["120", "150"] } as const;
export const tshirtColumns = { code: "グッズ商品コード", fit: "Tシャツ区分", color: "Tシャツ色", size: "Tシャツサイズ", initialStock: "EC初回在庫（枚）" } as const;
export const tshirtSkuPattern = /^gd_([a-f0-9]{32})_tshirt$/;
export const isTshirtSku = (skuId: string) => tshirtSkuPattern.test(skuId);

export const tshirtVariantSchema = z.object({
  code: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60),
  fit: z.enum(["大人", "キッズ"]),
  color: z.string().trim().min(1).max(28),
  size: z.enum(["S", "M", "L", "XL", "120", "150"]),
}).strict().refine(({ fit, size }) => (tshirtSizes[fit] as readonly string[]).includes(size));
export type TshirtVariant = z.infer<typeof tshirtVariantSchema>;

const asRecord = (value: unknown) => typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
function propertyText(value: unknown, type: "rich_text" | "select"): string | null {
  const prop = asRecord(value);
  if (prop.type !== type) return null;
  if (type === "select") {
    const name = asRecord(prop.select).name;
    return typeof name === "string" ? name : null;
  }
  if (!Array.isArray(prop.rich_text) || prop.rich_text.length >= 25) return null;
  const parts = prop.rich_text.map((piece) => asRecord(piece));
  if (parts.some((piece) => piece.type !== "text" || typeof piece.plain_text !== "string")) return null;
  return parts.map(({ plain_text }) => plain_text).join("").trim();
}

export const tshirtInitialStockSchema = z.number().int().nonnegative().safe();

export function readTshirtVariant(properties: Record<string, unknown>): TshirtVariant | null {
  const result = tshirtVariantSchema.safeParse({
    code: propertyText(properties[tshirtColumns.code], "rich_text"),
    fit: propertyText(properties[tshirtColumns.fit], "select"),
    color: propertyText(properties[tshirtColumns.color], "rich_text"),
    size: propertyText(properties[tshirtColumns.size], "select"),
  });
  return result.success ? result.data : null;
}

export function readTshirtInitialStock(properties: Record<string, unknown>): number | null {
  const property = asRecord(properties[tshirtColumns.initialStock]);
  const result = tshirtInitialStockSchema.safeParse(property.type === "number" ? property.number : null);
  return result.success ? result.data : null;
}

export function tshirtOrderName(title: string, variant: TshirtVariant): string {
  return `${title}｜${variant.fit}・${variant.color}・${variant.size}`;
}

export const tshirtShippingBreakdownSchema = z.object({ coffee: z.number().int().nonnegative().nullable(), tshirt: z.number().int().nonnegative() }).strict();
