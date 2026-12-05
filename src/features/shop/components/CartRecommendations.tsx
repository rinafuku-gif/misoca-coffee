"use client";

import { useState } from "react";
import type { BeanDisplay } from "../bean-display";
import type { CatalogProduct } from "../purchase-catalog";
import { ProductPhoto } from "./shop-catalog-parts";

type Recommendation = CatalogProduct & { display: BeanDisplay | null };
export const cartRecommendationLink = "inline-flex min-h-11 items-center text-sm text-karekusa underline underline-offset-4";

export function CartRecommendations({ items, heading, onAdd }: {
  items: readonly Recommendation[]; heading: string; onAdd(item: Recommendation): void;
}) {
  const [failed, setFailed] = useState(new Set<string>());
  if (!items.length) return null;
  return <section aria-label={heading} className="mb-4 rounded-sm bg-tsuchikabe p-4 text-left">
    <h2 className="mb-3 font-serif text-base text-konsumi">{heading}</h2>
    <ul className="grid gap-3 sm:grid-cols-2">
      {items.map(item => <li key={item.skuId} className="grid grid-cols-[4rem_1fr] items-start gap-3 rounded-sm bg-white p-2 sm:block">
        <div className="relative aspect-square overflow-hidden rounded-sm sm:mb-2">
          <ProductPhoto image={item.kind === "gift" ? "/images/experience/gallery-1.jpg" : item.display?.image ?? ""}
            alt={item.name} failed={failed.has(item.skuId)} sizes="(max-width: 639px) 64px, 160px"
            onError={() => setFailed(previous => new Set(previous).add(item.skuId))} />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-konsumi">{item.name}</p>
          <p className="text-xs text-haicha">{item.unit} ／ ¥{item.unitPrice.toLocaleString("ja-JP")}</p>
          <button type="button" aria-label={item.name + "をカートに入れる"} className={cartRecommendationLink}
            onClick={() => onAdd(item)}>カートに入れる</button>
        </div>
      </li>)}
    </ul>
  </section>;
}
