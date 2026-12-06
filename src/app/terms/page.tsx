import { experienceCancellationPolicy, experienceReschedulePolicy } from "@/features/reservation/cancellation-policy";
import type { Metadata } from "next";
import { PageHero } from "@/shared/ui/PageHero";
import { serviceMetadata } from "@/shared/seo/service-metadata";
import { purchaseConditions } from "@/features/shop/components/PurchaseTerms";
import { receivingTerms, tshirtShippingNotice } from "@/features/shop/receiving-method";

export const metadata: Metadata = serviceMetadata("/terms", {
  title: "利用規約",
  description: "三十日珈琲の利用規約。ウェブサイトとサービスの利用条件をご案内します。",
});

export default function TermsPage() {
  return (
    <>
      <PageHero title="TERMS" subtitle="利用規約" />
      <section className="py-16 md:py-24">
        <div className="max-w-3xl mx-auto px-4 prose prose-sm text-haicha">
          <h2>利用規約</h2>
          <p>この利用規約（以下「本規約」）は、三十日珈琲（以下「当店」）が提供するウェブサイトおよびサービスの利用条件を定めるものです。</p>

          <h3>第1条（適用）</h3>
          <p>本規約は、当店のウェブサイト（misocacoffee.com）およびオンラインショップをご利用いただくすべてのお客様に適用されます。</p>

          <h3>第2条（焙煎体験について）</h3>
          <ul>
            <li>焙煎体験は完全予約制です。</li>
            <li>{experienceCancellationPolicy}（日本時間）</li>
            <li>{experienceReschedulePolicy}</li>
            <li>天候や設備の都合により、やむを得ず体験内容を変更・中止する場合があります。</li>
          </ul>

          <h3>第3条（オンラインショップについて）</h3>
          <p>コーヒーの発送・お受け取りと、商品の返品条件は以下のとおりです。</p>
          <ul>
            <li>{purchaseConditions.shipping}</li>
            <li>{purchaseConditions.customerReturn}</li>
            <li>{purchaseConditions.defect}</li>
            <li>{receivingTerms.availability}</li>
            <li>{receivingTerms.localDelivery}</li>
            <li>{receivingTerms.storePickup}</li>
            <li>{receivingTerms.storePickupHold}</li>
            <li>{receivingTerms.storePickupDefect}</li>
            <li>焙煎・発送の日程を注文時にご案内している商品は、その日程に合わせて焙煎し、表示した発送予定日または受取準備予定日を基準にお渡しします。</li>
          </ul>

          <h4>Tシャツ</h4>
          <p>{tshirtShippingNotice}</p>

          <h4>焙煎体験ギフトチケット</h4>
          <p>ギフトチケットは電子チケットです。ご購入日の6か月後の同じ日の終わりまで（日本時間）に予約をお申し込みください。同じ日がない月は月末までです。体験日は期限後でも選べます。使用前はお店に日程変更をご相談いただけます。オンラインで購入できるときは、ご購入者宛てまたは指定した贈り先へのメールを選べます。チケットに記載した予約方法をご確認ください。LINE公式アカウント、メール、InstagramのDMでも日程をご相談いただけます。</p>

          <h3>第4条（知的財産権）</h3>
          <p>当サイトに掲載されている文章、画像、デザイン等の著作権は当店に帰属します。無断転載・複製を禁じます。</p>

          <h3>第5条（免責事項）</h3>
          <p>当店は、当サイトの情報の正確性について万全を期しておりますが、その完全性・正確性を保証するものではありません。</p>

          <h3>第6条（規約の変更）</h3>
          <p>当店は、必要に応じて本規約を変更できるものとします。変更後の規約は、当サイトに掲載した時点で効力を生じます。</p>

          <p className="text-xs text-haicha/60 mt-8">制定日: 2025年1月1日</p>
        </div>
      </section>
    </>
  );
}
