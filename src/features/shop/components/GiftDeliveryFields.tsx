"use client";

import { giftCancellationCopy } from "@/features/shop/gift-cancellation-copy";
import type { GiftDeliveryDraft } from "../gift-delivery";
import { useRef, useState } from "react";
import { purchaseUi } from "./purchase-ui";

const input = "mt-1 block min-h-12 w-full rounded-sm border border-usuzumi bg-kominka-white px-3 py-2 text-base";

export type GiftCardSuggestion = (input: { relationship:string; occasion:string; thought:string }) => Promise<string[]>;

export function GiftCardSuggestions({ suggest, select }: {suggest:GiftCardSuggestion; select(value:string):void}) {
  const [details, setDetails] = useState({ relationship: "", occasion: "", thought: "" });
  const [options, setOptions] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const pending = useRef(false);
  async function generate() {
    if (pending.current || Object.values(details).some(value => !value.trim())) return;
    pending.current = true;
    setOptions([]);
    setStatus("文面案を作成しています…");
    try {
      const result = await suggest(details);
      if (result.length !== 3 || new Set(result).size !== 3 || result.some(value => !value.trim() || value.length > 180)) throw Error();
      setOptions(result);
      setStatus("文面案が3つできました。選んだ後で編集できます。");
    } catch { setStatus("文面案を作れませんでした。メッセージは自分で入力できます。"); }
    finally { pending.current = false; }
  }
  return <details>
      <summary>メッセージの文面案を作る</summary>
      <label className="block">相手との関係<input className={input} maxLength={120} value={details.relationship} onChange={event => setDetails({ ...details, relationship: event.target.value })} /></label>
      <label className="block">贈るきっかけ<input className={input} maxLength={120} value={details.occasion} onChange={event => setDetails({ ...details, occasion: event.target.value })} /></label>
      <label className="block">伝えたいひとこと<input className={input} maxLength={120} value={details.thought} onChange={event => setDetails({ ...details, thought: event.target.value })} /></label>
      <button type="button" className={purchaseUi.secondary} onClick={() => void generate()}>3つの文面案を作る</button>
      <p role="status">{status}</p>
      {options.length > 0 && <ul>{options.map(option => <li key={option}><button type="button" className={purchaseUi.secondary} onClick={() => select(option)}>{option}</button></li>)}</ul>}
    </details>;
}

export function GiftDeliveryFields({ draft, invalid, disabled, change, suggest }: {
  draft: GiftDeliveryDraft; invalid: boolean; disabled: boolean; change(next: GiftDeliveryDraft): void;
  suggest?(input: { relationship: string; occasion: string; thought: string }): Promise<string[]>;
}) {
  return <fieldset id="gift-delivery" tabIndex={-1} disabled={disabled} className="space-y-3">
    <legend className="mb-2 font-medium text-konsumi">焙煎体験チケットのお届け</legend>
    <p>チケットは購入者のメールアドレスに届きます。</p>
    <label className="block">相手のお名前（任意）
      <input className={input} maxLength={40} autoComplete="off" value={draft.name}
        onChange={event => change({ ...draft, name: event.target.value })} />
    </label>
    <label className="block">メッセージ（任意）
      <textarea className={input} rows={3} maxLength={300} value={draft.message}
        onChange={event => change({ ...draft, message: event.target.value })} />
    </label>
    {suggest && <GiftCardSuggestions suggest={suggest} select={message=>change({...draft,message})} />}
    {draft.destination === "purchaser-link" && <p className="text-sm text-haicha">贈る用のリンクは購入者のチケット画面から発行できます。</p>}
    <p className="text-sm text-haicha">{giftCancellationCopy}</p>
    {invalid && <p role="alert" className="text-sm text-sumi">お名前とメッセージの入力を確認してください。</p>}
  </fieldset>;
}
