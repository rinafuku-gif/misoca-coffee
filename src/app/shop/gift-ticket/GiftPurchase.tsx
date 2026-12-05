"use client";

import { useEffect, useState } from "react";
import { readBeanDisplays, type BeanDisplay } from "@/features/shop/bean-display";
import { giftPurchaseRecommendations } from "@/features/shop/gift-purchase-recommendations";
import { ProductPhoto } from "@/features/shop/components/shop-catalog-parts";
import { quantityAfterAdd } from "@/features/shop/bean-cart";
import { readMoreCatalogPages, readPurchaseCatalog, roastingGiftProduct, type Catalog, type CatalogProduct } from "@/features/shop/purchase-catalog";
import { purchaseKeyForStatus, readPurchaseSession, writePurchaseSession } from "@/features/shop/purchase-session";
import { lineAccount } from "@/shared/ui/social-accounts";

type Availability = { state: "loading" | "stopped" | "unavailable" } | { state: "open"; product: CatalogProduct; catalog: Catalog };

export function GiftPurchase() {
  const [availability, setAvailability] = useState<Availability>({ state: "loading" });
  const [added, setAdded] = useState(false);
  const [notice, setNotice] = useState("");
  const [cartMessage, setCartMessage] = useState("");
  const [photos, setPhotos] = useState<BeanDisplay[]>([]);
  const [failedPhotos, setFailedPhotos] = useState(new Set<string>());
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
      const saved = readPurchaseSession(sessionStorage);
      if (saved.attempt || (!saved.history.length && purchaseKeyForStatus(sessionStorage))) {
        setNotice("お手続き中のご注文があります。カートでご確認ください。");
        return;
      }
      const current = saved.cart.find(line => line.skuId === product.skuId)?.quantity ?? 0;
      const quantity = quantityAfterAdd(product, current);
      if (quantity === null) {
        setNotice("この商品は購入できる上限までカートに入っています。");
        return;
      }
      if (!current && saved.cart.length >= 20) {
        setNotice("一度に選べる商品は20種類までです。カートで内容をご確認ください。");
        return;
      }
      const cart = current
        ? saved.cart.map(line => line.skuId === product.skuId ? { skuId: line.skuId, quantity } : line)
        : [...saved.cart, { skuId: product.skuId, quantity }];
      writePurchaseSession(sessionStorage, { ...saved, cart });
      setNotice("");
      setCartMessage(product.name + "をカートに入れました。");
      setAdded(true);
    } catch {
      setNotice("カートを保存できませんでした。");
    }
  }

  const recommendations = added && availability.state === "open" ? giftPurchaseRecommendations(availability.catalog, photos) : [];
  const linkClass = "inline-flex min-h-11 items-center text-sm text-karekusa underline underline-offset-4";
  return <div id="gift-purchase" className="scroll-mt-28">
    {availability.state === "loading" && <p role="status" className="mb-4 text-sm text-haicha">購入できるか確認しています…</p>}
    {availability.state === "unavailable" && <p role="status" className="mb-4 text-sm text-haicha">販売状況を確認できませんでした。時間をおいて開き直してください。</p>}
    {availability.state === "open" && <>
      <p className="mb-4 text-sm text-haicha">メールのお届け先はお支払い前に選べます。</p>
      <button type="button" onClick={() => addToCart(availability.product)} className="mb-4 flex min-h-11 w-full items-center justify-center bg-gold px-5 py-3 text-sm text-sumi hover:bg-gold-dark">
        カートに入れる
      </button>
      {notice && <p role="alert" className="mb-2 text-sm text-haicha">{notice}</p>}
      {added && !notice && <p role="status" className="mb-2 text-sm text-konsumi">{cartMessage}</p>}
      {recommendations.length > 0 && <section aria-labelledby="gift-cart-beans" className="mb-4 rounded-sm bg-tsuchikabe p-4">
        <h2 id="gift-cart-beans" className="mb-3 font-serif text-base text-konsumi">一緒に焙煎豆はいかがですか</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {recommendations.map(item => <li key={item.skuId} className="grid grid-cols-[4rem_1fr] items-start gap-3 rounded-sm bg-white p-2 sm:block">
            <div className="relative aspect-square overflow-hidden rounded-sm sm:mb-2">
              <ProductPhoto image={item.display?.image ?? ""} alt={item.name} failed={failedPhotos.has(item.skuId)}
                sizes="(max-width: 639px) 64px, 160px" onError={() => setFailedPhotos(previous => new Set(previous).add(item.skuId))} />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-konsumi">{item.name}</p>
              <p className="text-xs text-haicha">{item.unit} ／ ¥{item.unitPrice.toLocaleString("ja-JP")}</p>
              <button type="button" aria-label={item.name + "をカートに入れる"} className={linkClass} onClick={() => addToCart(item)}>カートに入れる</button>
            </div>
          </li>)}
        </ul>
      </section>}
      {(added || notice) && <div className="mb-4 flex flex-wrap gap-x-6">
        <a href="/shop/order?item=roasting-gift" className={linkClass}>カートを見る</a>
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
