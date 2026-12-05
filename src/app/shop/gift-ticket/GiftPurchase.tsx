"use client";

import { useEffect, useState } from "react";
import { readBeanDisplays, type BeanDisplay } from "@/features/shop/bean-display";
import { giftPurchaseRecommendations } from "@/features/shop/gift-purchase-recommendations";
import { CartRecommendations, cartRecommendationLink } from "@/features/shop/components/CartRecommendations";
import { readMoreCatalogPages, readPurchaseCatalog, roastingGiftProduct, type Catalog, type CatalogProduct } from "@/features/shop/purchase-catalog";
import { addCatalogItemToCart, cartAddNotice } from "@/features/shop/purchase-session";
import { lineAccount } from "@/shared/ui/social-accounts";

type Availability = { state: "loading" | "stopped" | "unavailable" } | { state: "open"; product: CatalogProduct; catalog: Catalog };

export function GiftPurchase() {
  const [availability, setAvailability] = useState<Availability>({ state: "loading" });
  const [purpose, setPurpose] = useState<"self" | "gift">("gift");
  const [added, setAdded] = useState(false);
  const [notice, setNotice] = useState("");
  const [cartMessage, setCartMessage] = useState("");
  const [photos, setPhotos] = useState<BeanDisplay[]>([]);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const first = await readPurchaseCatalog();
        if (!active) return;
        if (!first.acceptingOrders || !first.roastingGiftSku) {
          setAvailability({ state: "stopped" });
          return;
        }
        const catalog = await readMoreCatalogPages(first);
        const product = roastingGiftProduct(catalog);
        if (active) setAvailability(product ? { state: "open", product, catalog } : { state: "stopped" });
      } catch {
        if (active) setAvailability({ state: "unavailable" });
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!added) return;
    const cleanup = new AbortController();
    const timer = setTimeout(() => cleanup.abort(), 8000);
    void readBeanDisplays(cleanup.signal).then(rows => { if (!cleanup.signal.aborted) setPhotos(rows); });
    return () => { clearTimeout(timer); cleanup.abort(); };
  }, [added]);

  function addToCart(product: CatalogProduct) {
    if (availability.state !== "open") return;
    try {
      const result = addCatalogItemToCart(sessionStorage, product);
      if (result !== "added") {
        setNotice(cartAddNotice[result]);
        return;
      }
      setNotice("");
      setCartMessage(product.name + "をカートに入れました。");
      setAdded(true);
    } catch {
      setNotice("カートを保存できませんでした。");
    }
  }

  const recommendations = added && availability.state === "open" ? giftPurchaseRecommendations(availability.catalog, photos) : [];
  const linkClass = cartRecommendationLink;
  return <div id="gift-purchase" className="scroll-mt-28">
    {availability.state === "loading" && <p role="status" className="mb-4 text-sm text-haicha">購入できるか確認しています…</p>}
    {availability.state === "unavailable" && <p role="status" className="mb-4 text-sm text-haicha">販売状況を確認できませんでした。時間をおいて開き直してください。</p>}
    {availability.state === "open" && <>
      <fieldset className="mb-4 grid grid-cols-1 gap-2 text-left text-sm sm:grid-cols-2">
        <legend className="mb-2 text-konsumi">チケットの使い方を選ぶ</legend>
        <label className="flex min-h-11 items-center gap-2 rounded-sm border border-usuzumi px-3">
          <input type="radio" name="experience-purpose" checked={purpose==="self"} onChange={()=>setPurpose("self")} />
          自分で体験する
        </label>
        <label className="flex min-h-11 items-center gap-2 rounded-sm border border-usuzumi px-3">
          <input type="radio" name="experience-purpose" checked={purpose==="gift"} onChange={()=>setPurpose("gift")} />
          ギフトで贈る
        </label>
      </fieldset>
      <p className="mb-4 text-sm text-haicha">{purpose==="self" ? "ご購入者のメールで受け取れます。" : "メールのお届け先はお支払い前に選べます。"}</p>
      <button type="button" onClick={() => addToCart(availability.product)} className="mb-4 flex min-h-11 w-full items-center justify-center bg-gold px-5 py-3 text-sm text-sumi hover:bg-gold-dark">
        カートに入れる
      </button>
      {notice && <p role="alert" className="mb-2 text-sm text-haicha">{notice}</p>}
      {added && !notice && <p role="status" className="mb-2 text-sm text-konsumi">{cartMessage}</p>}
      <CartRecommendations items={recommendations} heading="一緒に焙煎豆はいかがですか" onAdd={addToCart} />
      {(added || notice) && <div className="mb-4 flex flex-wrap gap-x-6">
        <a href={`/shop/order?item=roasting-gift&experience=${purpose}`} className={linkClass}>カートを見る</a>
        <a href="/shop" className={linkClass}>買い物を続ける</a>
      </div>}
    </>}
    {availability.state === "stopped" && <>
      <p className="mb-4 text-sm text-haicha">ご購入方法はLINEまたはメールでお問い合わせください。</p>
      <div className="mb-4 flex flex-wrap gap-x-6">
        <a href={lineAccount.href} className={linkClass} target="_blank" rel="noopener noreferrer">LINEでギフト券を相談する</a>
        <a href="mailto:misocacoffee@gmail.com" className={linkClass}>メールでギフト券を相談する</a>
      </div>
    </>}
  </div>;
}
