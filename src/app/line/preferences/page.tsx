import type { Metadata } from "next";
import { chatUrl, LineGuide, lineMessageUrl, mainLink, minorLink } from "../guide";
import { lineSubscriptionsEnabled } from "./status";

export const metadata: Metadata = {
  title: "三十日珈琲からのお知らせ",
  description: "三十日珈琲の公式LINEで、受け取りたいテーマを選べます。",
};

const subscriptions = [
  { label: "豆と新商品", description: "焙煎豆の注文受付・締切、新しい豆や商品のご案内。" },
  { label: "焙煎所からのお便り", description: "焙煎体験、営業日やイベント、焙煎所の日々をお知らせします。" },
] as const;

export default async function LinePreferences() {
  if (!await lineSubscriptionsEnabled()) {
    return <LineGuide title="三十日珈琲からのお知らせ">
      <p id="line-subscription-settings">受け取り設定は一時停止中です。お知らせを停止したいときは、三十日珈琲のLINEにご連絡ください。</p>
      <a className={mainLink} href={chatUrl}>三十日珈琲のLINEを開く</a>
    </LineGuide>;
  }
  return <LineGuide title="三十日珈琲からのお知らせ">
    <p id="line-subscription-settings">受け取りたいテーマを選び、LINEに表示されたメッセージを送信してください。停止する場合も同じ手順です。</p>
    {subscriptions.map(({ label, description }) => <section className="border-t border-usuzumi pt-6" aria-label={label} key={label}>
      <h2 className="mb-2 font-serif text-xl text-konsumi">{label}</h2>
      <p className="mb-4 text-sm text-haicha">{description}</p>
      <div className="flex flex-wrap gap-3">
        <a aria-label={`${label}を受け取る`} className={mainLink} href={lineMessageUrl(label + "を受け取る")}>受け取る</a>
        <a aria-label={`${label}を停止`} className={minorLink} href={lineMessageUrl(label + "を停止")}>停止する</a>
      </div>
    </section>)}
    <a className="inline-flex min-h-11 items-center underline underline-offset-4" href={lineMessageUrl("三十日珈琲のお知らせを停止")}>すべてのお知らせを停止する</a>
  </LineGuide>;
}
