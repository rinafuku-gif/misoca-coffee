"use client";

import { useState } from "react";
import { tshirtOrderName, tshirtSizes, type TshirtVariant } from "../tshirt";
import { tshirtShippingNotice } from "../receiving-method";
import { AddToCartButton, yen, type BeanItem } from "./BeanCard";
import { CloseIcon, ProductPhoto } from "./shop-catalog-parts";
import { useDialog } from "./use-dialog";
import { purchaseUi } from "./purchase-ui";

type Fit = TshirtVariant["fit"];
type Shirt = { item: BeanItem; variant: TshirtVariant };
export type TshirtGroup = { code: string; name: string; shirts: Shirt[] };

export function groupTshirts(items: readonly BeanItem[]): TshirtGroup[] {
  const groups = new Map<string, TshirtGroup>();
  for (const item of items) {
    const display = item.display;
    const variant = display?.tshirt;
    if (!variant || display.category !== "Tシャツ" || item.kind !== "physical" || item.unit !== "1枚" ||
      item.name !== tshirtOrderName(display.name.trim(), variant)) continue;
    const group = groups.get(variant.code) ?? { code: variant.code, name: display.name.trim(), shirts: [] };
    group.shirts.push({ item, variant });
    groups.set(variant.code, group);
  }
  return [...groups.values()].filter(({ name, shirts }) =>
    shirts.every(({ variant, item }) => item.display?.name.trim() === name &&
      shirts.filter(({ variant: row }) => row.fit === variant.fit && row.size === variant.size).length === 1 &&
      shirts.every(({ variant: row, item: sibling }) => row.fit !== variant.fit || row.color === variant.color && sibling.unitPrice === item.unitPrice)));
}

function shirtFits(group: TshirtGroup) {
  return (Object.keys(tshirtSizes) as Fit[]).flatMap(fit => {
    const shirts = group.shirts.filter(({ variant }) => variant.fit === fit);
    if (!shirts.length) return [];
    return [{ fit, shirts, sample: shirts.find(({ item }) => item.display?.image) ?? shirts[0] }];
  });
}

export function TshirtCard({ group, onOpen, imageFailed, onImageError }: {
  group: TshirtGroup; onOpen: () => void; imageFailed: ReadonlySet<string>; onImageError: (sku: string) => void;
}) {
  const fits = shirtFits(group);
  const photo = fits.find(({ sample }) => sample.item.display?.image)?.sample ?? fits[0].sample;
  return (
    <article className="group flex h-full flex-col">
      <button type="button" onClick={onOpen} aria-label={`${group.name}のサイズを見る`} className="w-full text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-karekusa">
        <div className="relative mb-6 aspect-[4/5] overflow-hidden">
          <ProductPhoto image={photo.item.display?.image ?? ""} alt={`${group.name} ${photo.variant.color}`} failed={imageFailed.has(photo.item.skuId)} onError={() => onImageError(photo.item.skuId)} sizes="(max-width: 768px) 100vw, 33vw" className="object-cover transition-transform duration-[1.5s] group-hover:scale-[1.03]" />
        </div>
        <h3 className="mb-3 font-serif text-lg font-light tracking-wider text-konsumi">{group.name}</h3>
      </button>
      <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-karekusa-dark">
        {fits.map(({ fit, sample }) => <div key={fit} className="contents"><dt>{fit}</dt><dd>{yen(sample.item.unitPrice)}／1枚 <span className="text-sm">税込</span></dd></div>)}
      </dl>
      <button type="button" className={`${purchaseUi.secondary} mt-auto self-start`} onClick={onOpen}>サイズを選ぶ</button>
    </article>
  );
}

export function TshirtDetail({ group, quantity, blocked, onAdd, onClose, imageFailed, onImageError }: {
  group: TshirtGroup;
  quantity: (sku: string) => number;
  blocked: boolean;
  onAdd: (item: BeanItem) => void;
  onClose: () => void;
  imageFailed: ReadonlySet<string>;
  onImageError: (sku: string) => void;
}) {
  const panel = useDialog<HTMLDivElement>(true, onClose);
  const fits = shirtFits(group);
  const [fit, setFit] = useState<Fit>(fits[0].fit);
  const [size, setSize] = useState<TshirtVariant["size"] | "">("");
  const range = fits.find((row) => row.fit === fit) ?? fits[0];
  const chosen = range.shirts.find(({ variant }) => variant.size === size);
  const { item, variant } = range.sample;
  const label = "min-h-11 min-w-11 cursor-pointer border border-karekusa/45 px-3 py-2 has-checked:border-karekusa has-checked:bg-tsuchikabe focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-karekusa";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden="true" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="tshirt-title" tabIndex={-1} className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-sm bg-kominka-white shadow-lg focus:outline-none">
        <button type="button" data-autofocus onClick={onClose} aria-label="閉じる" className="absolute right-3 top-3 z-10 flex size-11 items-center justify-center rounded-sm bg-kominka-white text-karekusa-dark focus-visible:outline-2 focus-visible:outline-karekusa"><CloseIcon /></button>
        <div className="relative aspect-[3/2] overflow-hidden">
          <ProductPhoto image={item.display?.image ?? ""} alt={`${group.name} ${variant.color}`} failed={imageFailed.has(item.skuId)} onError={() => onImageError(item.skuId)} sizes="(max-width: 768px) 100vw, 672px" variant="modal" />
        </div>
        <div className="space-y-5 p-5 sm:p-8">
          <h2 id="tshirt-title" className="font-serif text-xl font-light tracking-wider text-konsumi md:text-2xl">{group.name}</h2>
          {item.display?.description && <p className="whitespace-pre-line break-words text-karekusa-dark">{item.display.description}</p>}
          <fieldset>
            <legend className="mb-2 font-medium text-konsumi">区分と色</legend>
            <div className="flex flex-wrap gap-2">
              {fits.map(({ fit: value, sample }) => (
                <label key={value} className={label}>
                  <input type="radio" name="tshirt-fit" checked={range.fit === value} className="sr-only" onChange={() => { setFit(value); setSize(""); }} />
                  {value}（{sample.variant.color}）
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 font-medium text-konsumi">サイズ</legend>
            <div className="flex flex-wrap gap-2">
              {tshirtSizes[range.fit].map(value => {
                const row = range.shirts.find(({ variant }) => variant.size === value);
                if (!row) return null;
                const available = row.item.maxQuantity > 0;
                return (
                  <label key={value} className={`${label} text-center has-disabled:cursor-default has-disabled:text-karekusa/65`}>
                    <input type="radio" name="tshirt-size" disabled={!available} checked={size === value && available} className="sr-only" onChange={() => setSize(value)} />
                    {value}{!available && <span className="block text-xs">在庫なし</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-usuzumi pt-4">
            <p aria-live="polite" className="font-medium text-karekusa-dark">{yen(item.unitPrice)}／1枚 <span className="text-sm">税込</span></p>
            {chosen ? <AddToCartButton item={chosen.item} quantity={quantity(chosen.item.skuId)} blocked={blocked} added={false} onAdd={() => onAdd(chosen.item)} large />
              : <button type="button" className={purchaseUi.secondary} disabled>サイズを選択してください</button>}
          </div>
          <p className="text-sm text-karekusa-dark">{tshirtShippingNotice}</p>
        </div>
      </div>
    </div>
  );
}
