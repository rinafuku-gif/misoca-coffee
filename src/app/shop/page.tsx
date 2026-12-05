import { siteOrigin } from "@/shared/site-origin";
import type { Metadata } from "next";
import Link from "next/link";
import ShopCatalog from "@/features/shop/components/ShopCatalog";
import { PurchasePanel } from "@/features/shop/components/PurchasePanel";
import { WhyOnline } from "@/features/shop/components/WhyOnline";
import { SHOP_PAUSED } from "@/features/shop/policy";

const title = "オンラインショップ";
const description = SHOP_PAUSED
  ? "三十日珈琲 Shared Roastingのコーヒー豆とギフトのご案内。現在、Webでの注文受付を休止しています。"
  : "三十日珈琲 Shared Roastingのコーヒー豆とギフトのご案内。商品と購入方法をご確認いただけます。";
const url = `${siteOrigin}/shop`;

// Page-level metadata avoids making /shop the canonical of child order pages.
export const metadata: Metadata = {
  title, description,
  alternates: { canonical: url },
  openGraph: {
    title: `${title} | 三十日珈琲`, description, url, type: "website", locale: "ja_JP",
    images: ["/images/experience/coffee-beans-close.jpg"],
  },
  twitter: {
    card: "summary_large_image", title: `${title} | 三十日珈琲`, description,
    images: ["/images/experience/coffee-beans-close.jpg"],
  },
};

export default function ShopPage() {
  // Keep the current pause and its product guide. Once reopening is approved,
  // use the ledger-backed flow, never revive the legacy checkout/cart.
  // While paused, ShopCatalog itself places WhyOnline right before 配送について.
  // After reopening, the same section follows the purchase panel.
  return (
    <>
      {SHOP_PAUSED ? <ShopCatalog /> : <><PurchasePanel shopRoot giftCards={process.env.MISOCA_GIFT_CARDS === "v1"} /><WhyOnline /></>}
      <section className="mx-auto max-w-5xl px-6 py-10 text-center">
        <h2 className="font-serif text-lg text-konsumi">焙煎体験のギフトチケット</h2>
        <p className="mt-2 text-sm text-haicha">電子チケットの贈り方と、お持ちの方のご予約方法をご案内します。</p>
        <Link href="/shop/gift-ticket" className="mt-4 inline-flex min-h-11 items-center border border-karekusa/30 px-6 text-sm text-karekusa hover:bg-karekusa hover:text-white">
          ギフトチケットを見る
        </Link>
      </section>
    </>
  );
}
