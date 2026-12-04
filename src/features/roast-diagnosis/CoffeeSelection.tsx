"use client";

import { useId, useState } from "react";
import { readBeanDisplays, type BeanDisplay } from "../shop/bean-display";
import { readMoreCatalogPages, readPurchaseCatalog, type Catalog } from "../shop/purchase-catalog";
import { shopItemHrefFor } from "../shop/shop-item-link";
import { countries, countryFrom, experienceCountries, findCoffeeCandidates, flavorLabels, originExamples, type Country, type Flavor } from "./coffee-selection";
import { experienceBeansPath, experienceBeansResponse, type ExperienceBeans } from "./experience-beans";

const selectClass = "mt-2 min-h-11 w-full border border-karekusa/55 bg-kominka-white px-3 py-2 text-sumi focus-visible:outline-2 focus-visible:outline-karekusa";
const linkClass = "inline-flex min-h-11 items-center text-karekusa-dark underline underline-offset-4 hover:text-sumi focus-visible:outline-2 focus-visible:outline-karekusa";
const actionClass = "inline-flex min-h-11 items-center border border-karekusa bg-karekusa px-4 py-2 font-medium text-kominka-white hover:bg-karekusa-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-karekusa disabled:opacity-70";

type ShopState = { status: "idle" | "loading" | "error" } | {
  status: "ready";
  catalog: Catalog;
  displays: BeanDisplay[];
};
type ExperienceState = { status: "idle" | "loading" | "error" } | { status: "ready"; beans: ExperienceBeans };

export type RoastBeanChoice = { name: string; origin?: Country; lotKey?: string; liveLotKey?: string };

export function CoffeeSelection({ flavor, onFlavor, country, onCountry, green, acidity = "", body = "", avoid = "", shopSource, onRoastBean }: {
  flavor: Flavor | "";
  onFlavor: (value: Flavor | "") => void;
  country: Country | "";
  onCountry: (value: Country | "") => void;
  green?: { value: Country | ""; onChange: (value: Country | "") => void };
  acidity?: string;
  body?: string;
  avoid?: string;
  onRoastBean?: (bean: RoastBeanChoice) => void;
  shopSource?: {
    catalog: Catalog;
    displays: readonly BeanDisplay[];
    onOpen: (sku: string) => void;
    onMore: () => void;
    busy: boolean;
    stale: boolean;
  };
}) {
  const [standaloneShop, setShop] = useState<ShopState>({ status: "idle" });
  const [experience, setExperience] = useState<ExperienceState>({ status: "idle" });
  const [experienceChoice, setExperienceChoice] = useState("");
  const experienceSelectId = useId();
  const selectedBean = experience.status === "ready" && experienceChoice !== ""
    ? experience.beans.items[Number(experienceChoice)] : undefined;
  const shop = shopSource ? { ...shopSource, status: "ready" as const } : standaloneShop;
  const examples = flavor ? originExamples[flavor] : [];
  const candidates = shop.status === "ready" && !shopSource?.stale
    ? findCoffeeCandidates(shop.catalog, shop.displays, { flavor, country, acidity, body, avoid })
    : [];

  async function searchShop() {
    setShop({ status: "loading" });
    const displayController = new AbortController();
    const timer = setTimeout(() => displayController.abort(), 5000);
    try {
      const [catalog, displays] = await Promise.all([
        readPurchaseCatalog().then((catalog) => readMoreCatalogPages(catalog)),
        readBeanDisplays(displayController.signal, Boolean(onRoastBean)),
      ]);
      setShop({ status: "ready", catalog, displays });
    } catch {
      setShop({ status: "error" });
    } finally {
      clearTimeout(timer);
      displayController.abort();
    }
  }

  async function searchExperienceBeans() {
    setExperience({ status: "loading" });
    try {
      const response = await fetch(experienceBeansPath, { credentials: "omit", signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error("EXPERIENCE_BEANS_UNAVAILABLE");
      const beans = experienceBeansResponse.parse(await response.json());
      setExperienceChoice("");
      setExperience({ status: "ready", beans });
    } catch {
      setExperience({ status: "error" });
    }
  }

  return (
    <section aria-label="豆を選ぶ" className={shopSource ? "pb-5" : "mb-7 border-y border-usuzumi py-5 md:py-7"}>
      {!shopSource && <h3 className="mb-2 font-serif text-lg font-light leading-relaxed tracking-wide text-konsumi md:text-xl">好みに合う豆を探す</h3>}
      <p className="mb-4 text-karekusa-dark">香りの方向から選べます。産地の例は探す目安です。同じ国でも、農園や精製方法、焙煎で味は変わります。</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block font-medium">香りの方向
          <select value={flavor} className={selectClass} onChange={(event) => {
            onFlavor(event.target.value as Flavor | "");
            onCountry("");
          }}>
            <option value="">{shopSource ? "特に決めていない" : "飲み比べて決める"}</option>
            {Object.entries(flavorLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="block font-medium">気になる生産国（任意）
          <select value={country} className={selectClass} onChange={(event) => onCountry(event.target.value as Country | "")}>
            <option value="">どの産地でも</option>
            {examples.length > 0 && <optgroup label="この方向の産地例">
              {examples.map(({ country: key }) => <option key={key} value={key}>{countries[key].label}</option>)}
            </optgroup>}
            <optgroup label="ほかの生産国">
              {(Object.keys(countries) as Country[]).filter((key) => !examples.some((example) => example.country === key)).map((key) => (
                <option key={key} value={key}>{countries[key].label}</option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>
      {examples.length > 0 && <details className="mt-2">
        <summary className="min-h-11 cursor-pointer py-2 text-karekusa-dark">産地ごとの味わいの例を見る</summary>
        <ul className="space-y-2 text-sm leading-relaxed">
          {examples.map(({ country: key, example, source }) => (
            <li key={key}><strong className="font-medium">{countries[key].label}</strong>　{example} <a href={source} target="_blank" rel="noopener noreferrer" className="text-karekusa-dark underline underline-offset-4">出典</a></li>
          ))}
        </ul>
      </details>}

      {green && <div className="mt-4 border-t border-usuzumi pt-4">
        <h4 className="mb-2 font-medium text-konsumi">焙煎体験で使う生豆</h4>
        <p className="mb-3 text-karekusa-dark">販売中で在庫がある豆から選べます。ご予約当日の在庫はスタッフと確認してください。</p>
        {onRoastBean && <div className="mb-3">
          {(experience.status !== "ready" || !experience.beans.items.length) &&
            <button type="button" className={actionClass} disabled={experience.status === "loading"} onClick={() => void searchExperienceBeans()}>
              {experience.status === "loading" ? "在庫のある豆を確認中…" : "在庫のある豆を確認"}
            </button>}
          <div aria-live="polite">
            {experience.status === "error" && <p className="mt-2">豆の在庫を確認できませんでした。産地の希望を残して進められます。</p>}
            {experience.status === "ready" && (!experience.beans.configured || !experience.beans.items.length) &&
              <p className="mt-2">現在、在庫のある豆はありません。</p>}
          </div>
          {experience.status === "ready" && experience.beans.items.length > 0 && <>
            <div className="max-w-sm">
              <label htmlFor={experienceSelectId} className="block font-medium">販売中の豆</label>
              <select id={experienceSelectId} value={experienceChoice} className={selectClass} onChange={event => setExperienceChoice(event.target.value)}>
                <option value="">豆を選ぶ</option>
                {experience.beans.items.map((bean, index) => (
                  <option key={index} value={index}>{bean.origin ? `${bean.name}（${bean.origin}）` : bean.name}</option>
                ))}
              </select>
            </div>
            {selectedBean?.flavor && <p className="mt-2 text-sm text-karekusa-dark">{selectedBean.flavor}</p>}
            <button type="button" className={`${linkClass} disabled:opacity-60`} disabled={!selectedBean} onClick={() => {
              if (selectedBean) onRoastBean({
                name: selectedBean.name,
                origin: countryFrom(selectedBean.origin) ?? countryFrom(selectedBean.name),
                lotKey: selectedBean.roastWorldLotKey,
                liveLotKey: selectedBean.roastWorldLiveLotKey,
              });
            }}>この豆で焙煎を考える</button>
          </>}
        </div>}
        <label className="block max-w-sm font-medium">生豆の希望
          <select value={green.value} className={selectClass} onChange={(event) => green.onChange(event.target.value as Country | "")}>
            <option value="">当日の豆から相談する</option>
            {[...experienceCountries].sort((a, b) => Number(b === country) - Number(a === country) ||
              Number(examples.some((example) => example.country === b)) - Number(examples.some((example) => example.country === a)))
              .map((key) => <option key={key} value={key}>{countries[key].label}</option>)}
          </select>
        </label>
      </div>}

      <div className="mt-5 border-t border-usuzumi pt-4">
        {shopSource ? <h3 className="mb-2 font-medium text-konsumi">販売中の候補</h3> : <h4 className="mb-2 font-medium text-konsumi">オンラインショップで買う豆</h4>}
        {shop.status !== "ready" && (
          <button type="button" disabled={shop.status === "loading"} onClick={() => void searchShop()} className={actionClass}>
            {shop.status === "loading" ? "販売中の豆を確認中…" : "販売中の豆から探す"}
          </button>
        )}
        <div aria-live="polite">
          {shop.status === "error" && <p className="mt-3">ショップの情報を読み込めませんでした。再試行するか、ショップで確認できます。</p>}
          {shop.status === "ready" && (shopSource?.stale ? <p>商品一覧を更新すると、販売中の候補を確認できます。</p> : shop.catalog.acceptingOrders ? (
            <>
              {candidates.length ? (
                <ul className="divide-y divide-usuzumi border-y border-usuzumi">
                  {candidates.map(({ item, origin, roast, isInfused, reason }) => {
                    const tastingNote = item.merchandising?.note || item.display?.flavor || item.publication?.content.description || item.display?.description;
                    return (
                      <li key={item.skuId} className="py-3">
                        {shopSource ? (
                          <button type="button" className={`${linkClass} cursor-pointer text-left font-medium break-words`} onClick={() => shopSource.onOpen(item.skuId)}>
                            {item.name}<span aria-hidden="true" className="ml-2 shrink-0">→</span>
                          </button>
                        ) : (
                          <a href={shopItemHrefFor(item.skuId)} className={`${linkClass} font-medium break-words`}>
                            {item.name}<span aria-hidden="true" className="ml-2 shrink-0">→</span>
                          </a>
                        )}
                        <p className="text-sm text-karekusa-dark">{[origin && countries[origin].label, roast && `おすすめ ${roast}`, isInfused && "香り付け加工あり"].filter(Boolean).join(" · ")}</p>
                        {tastingNote && <p className="mt-1 line-clamp-2 wrap-anywhere">{tastingNote}</p>}
                        <p className="mt-1 text-sm text-karekusa-dark">{reason}</p>
                        {onRoastBean && <button type="button" className={linkClass} onClick={() => onRoastBean({
                          name: item.name, origin, lotKey: item.display?.roastWorldLotKey, liveLotKey:item.display?.roastWorldLiveLotKey,
                        })}>
                          この豆で焙煎を考える
                        </button>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>{country ? "この産地の豆は現在の候補にありません。「どの産地でも」にすると、香りが近い豆を探せます。" : "近い候補は見つかりませんでした。香りの方向を変えるか、商品一覧で見比べられます。"}</p>
              )}
              {shop.catalog.nextOffset !== null && (shopSource
                ? <button type="button" className={`${linkClass} disabled:opacity-70`} disabled={shopSource.busy} onClick={shopSource.onMore}>ほかの豆も探す</button>
                : <p className="mt-2 text-sm text-karekusa-dark">読み込んだ商品から探した候補です。全商品はショップで確認できます。</p>)}
            </>
          ) : <p>現在、ショップは注文受付を停止しています。</p>)}
        </div>
        {!shopSource && (shop.status === "ready" || shop.status === "error") && <a href="/shop" className={linkClass}>オンラインショップを見る</a>}
      </div>
    </section>
  );
}
