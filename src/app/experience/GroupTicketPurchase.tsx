"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { purchaseUi } from "@/features/shop/components/purchase-ui";
import { reportPublicCommerce } from "@/features/discovery/commerce-events";
import { readMoreCatalogPages, readPurchaseCatalog } from "@/features/shop/purchase-catalog";
import { addCatalogItemToCart, cartAddNotice } from "@/features/shop/purchase-session";
import { groupTicketParty, isGroupTicketLine } from "@/features/shop/roasting-group-ticket";

type Product = Awaited<ReturnType<typeof readPurchaseCatalog>>["items"][number];
const yen = new Intl.NumberFormat("ja-JP",{style:"currency",currency:"JPY"});

export function GroupTicketPurchase() {
  const [options,setOptions]=useState<Product[]>([]);
  const [sku,setSku]=useState("");
  const [notice,setNotice]=useState("");
  const [added,setAdded]=useState(false);
  useEffect(()=>{
    let current=true;
    void readPurchaseCatalog().then(async first=>{
      if (!first.acceptingOrders) return;
      const catalog=await readMoreCatalogPages(first);
      if (!current) return;
      const available=catalog.items.filter(item=>item.maxQuantity>0 &&
        isGroupTicketLine({...item,price:item.unitPrice}))
        .sort((a,b)=>groupTicketParty(a.skuId)!-groupTicketParty(b.skuId)!);
      setOptions(available);
      setSku(available[0]?.skuId ?? "");
    }).catch(()=>{});
    return ()=>{current=false;};
  },[]);
  if (!options.length) return null;
  const selected=options.find(item=>item.skuId===sku);
  function add() {
    if (!selected) return;
    const result=addCatalogItemToCart(sessionStorage,selected);
    if (result!=="added") {setNotice(cartAddNotice[result]);return;}
    reportPublicCommerce("add_to_cart",selected);
    setAdded(true);
    setNotice("カートに入れました。");
  }
  return <div className="mb-4 grid gap-3 text-sm">
    <p>お支払い後に届くチケットから日程を予約できます。</p>
    <label>人数
      <select className="mt-1 block min-h-11 w-full border border-karekusa/30 px-3" value={sku}
        onChange={event=>{setSku(event.target.value);setNotice("");setAdded(false);}}>
        {options.map(item=><option value={item.skuId} key={item.skuId}>{groupTicketParty(item.skuId)}名 ／ {yen.format(item.unitPrice)}</option>)}
      </select>
    </label>
    <button type="button" className={purchaseUi.primary} onClick={add} disabled={!selected}>カートに入れる</button>
    {notice && <p role="status">{notice}</p>}
    {added && <Link href="/shop/order?cart=1" className={purchaseUi.secondary}>カートを見る</Link>}
  </div>;
}
