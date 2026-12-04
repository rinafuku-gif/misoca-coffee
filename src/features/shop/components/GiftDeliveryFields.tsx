"use client";

import type { GiftDeliveryDraft } from "../gift-delivery";
import { purchaseUi } from "./purchase-ui";

const input = "mt-1 block min-h-12 w-full rounded-sm border border-usuzumi bg-kominka-white px-3 py-2 text-base";

export function GiftDeliveryFields({ draft, invalid, disabled, change }: {
  draft: GiftDeliveryDraft; invalid: boolean; disabled: boolean; change(next: GiftDeliveryDraft): void;
}) {
  return <fieldset id="gift-delivery" tabIndex={-1} disabled={disabled} className="space-y-3">
    <legend className="mb-2 font-medium text-konsumi">ギフトチケットのお届け</legend>
    <label className="flex min-h-11 items-center gap-3">
      <input type="radio" name="gift-destination" className={purchaseUi.checkbox} checked={draft.destination === "buyer"}
        onChange={() => change({ ...draft, destination: "buyer", email: "", confirmEmail: "" })} />
      自分のメールで受け取り、相手に贈る
    </label>
    <label className="flex min-h-11 items-center gap-3">
      <input type="radio" name="gift-destination" className={purchaseUi.checkbox} checked={draft.destination === "recipient"}
        onChange={() => change({ ...draft, destination: "recipient" })} />
      相手のメールに直接届ける
    </label>
    {draft.destination === "recipient" && <>
      <label className="block">相手のメールアドレス
        <input className={input} type="email" maxLength={254} autoComplete="off" value={draft.email}
          onChange={event => change({ ...draft, email: event.target.value })} />
      </label>
      <label className="block">相手のメールアドレスをもう一度
        <input className={input} type="email" maxLength={254} autoComplete="off" value={draft.confirmEmail}
          onChange={event => change({ ...draft, confirmEmail: event.target.value })} />
      </label>
    </>}
    <label className="block">相手のお名前（任意）
      <input className={input} maxLength={40} autoComplete="off" value={draft.name}
        onChange={event => change({ ...draft, name: event.target.value })} />
    </label>
    <label className="block">メッセージ（任意）
      <textarea className={input} rows={3} maxLength={300} value={draft.message}
        onChange={event => change({ ...draft, message: event.target.value })} />
    </label>
    <p className="text-sm text-haicha">複数枚ご購入の場合、すべて同じ宛先へお届けします。</p>
    {invalid && <p role="alert" className="text-sm text-sumi">相手のメールアドレスとメッセージの入力を確認してください。</p>}
  </fieldset>;
}
