import type { Metadata } from "next";
import { PageHero } from "@/shared/ui/PageHero";
import { serviceMetadata } from "@/shared/seo/service-metadata";
import { receivingLegalNotice, shippingFeeNotation, tshirtShippingNotice } from "@/features/shop/receiving-method";
import { PickupGuideText } from "@/features/shop/components/PickupGuideText";

export const metadata: Metadata = serviceMetadata("/tokushoho", {
  title: "特定商取引法に基づく表記",
  description: "三十日珈琲の特定商取引法に基づく表記。販売業者、連絡先、商品のお取引条件を掲載しています。",
});

export default function TokushohoPage() {
  return (
    <>
      <PageHero title="LEGAL" subtitle="特定商取引法に基づく表記" />
      <section className="py-24 md:py-32">
        <div className="max-w-3xl mx-auto px-4">
          <div className="bg-white p-8 rounded-sm">
            <dl className="space-y-4 text-sm">
              {[
                ["販売業者", "三十日珈琲（稲福良祐・後藤伸啓）"],
                ["所在地", "〒409-0115 山梨県上野原市松留939"],
                ["メールアドレス", "misocacoffee@gmail.com"],
                ["電話番号", "ご請求いただければ、遅滞なく開示いたします"],
                ["販売価格", "各商品ページに記載"],
                [receivingLegalNotice.methodsTerm, receivingLegalNotice.methods],
                ["コーヒーの送料", `${shippingFeeNotation}。${receivingLegalNotice.fee}`],
                ["Tシャツの送料", tshirtShippingNotice],
                ["お支払い方法", "クレジットカード（Stripe）"],
                ["商品の引き渡し時期", `ご注文をいただいてから焙煎するため、注文確定後7日以内に発送します。${receivingLegalNotice.handover}`],
                ["焙煎・発送の日程がある商品", "焙煎・発送の日程のある商品は、表示した発送予定日または受取準備予定日を基準にお渡しします。"],
                [receivingLegalNotice.placeTerm, receivingLegalNotice.place],
                ["返品・交換", "商品到着後7日以内にご連絡ください（店頭受け取りは、お受け取り後7日以内）"],
              ].map(([dt, dd]) => (
                <div key={dt} className="flex border-b border-usuzumi/30 pb-4">
                  <dt className="w-40 text-haicha flex-shrink-0">{dt}</dt>
                  <dd className="text-sumi min-w-0 break-words"><PickupGuideText text={dd} /></dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
    </>
  );
}
