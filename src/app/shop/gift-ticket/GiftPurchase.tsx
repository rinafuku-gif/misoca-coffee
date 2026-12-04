"use client";

import { useEffect, useState } from "react";
import { readMoreCatalogPages, readPurchaseCatalog, roastingGiftProduct } from "@/features/shop/purchase-catalog";
import { roastingGiftCartHref } from "@/features/shop/shop-item-link";
import { lineAccount } from "@/shared/ui/social-accounts";

export function GiftPurchase() {
  const [canBuy, setCanBuy] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const first = await readPurchaseCatalog();
        if (!active || !first.acceptingOrders || !first.roastingGiftSku) return;
        const catalog = await readMoreCatalogPages(first, first.roastingGiftSku);
        if (active) setCanBuy(Boolean(roastingGiftProduct(catalog)));
      } catch {
        // The purchase requires a current catalog. Keep the inquiry links usable.
      }
    }
    void load();
    return () => { active = false; };
  }, []);
  return <div id="gift-purchase" className="scroll-mt-28">
    {canBuy ? <>
      <p className="mb-4 text-sm text-haicha">メールのお届け先はお支払い前に選べます。</p>
      <a href={roastingGiftCartHref} className="mb-4 flex min-h-11 w-full items-center justify-center bg-gold px-5 py-3 text-sm text-sumi hover:bg-gold-dark">
        カートに入れる
      </a>
    </> : <p className="mb-4 text-sm text-haicha">ご購入方法はLINEまたはメールでお問い合わせください。</p>}
    <a href={lineAccount.href} className="mb-4 flex min-h-11 items-center justify-center text-sm text-karekusa underline underline-offset-4"
      target="_blank" rel="noopener noreferrer">LINEでギフト券を相談する</a>
    <a href="mailto:misocacoffee@gmail.com" className="mb-4 flex min-h-11 items-center justify-center text-sm text-karekusa underline underline-offset-4">
      メールでギフト券を相談する
    </a>
  </div>;
}
