import type { Metadata } from "next";
import { PageHero } from "@/shared/ui/PageHero";
import { serviceMetadata } from "@/shared/seo/service-metadata";

export const metadata: Metadata = serviceMetadata("/privacy", {
  title: "プライバシーポリシー",
  description: "三十日珈琲のプライバシーポリシー。個人情報の取り扱い、利用目的、お問い合わせ先をご案内します。",
});

export default function PrivacyPage() {
  return (
    <>
      <PageHero title="PRIVACY POLICY" subtitle="プライバシーポリシー" />
      <section className="py-16 md:py-24">
        <div className="max-w-3xl mx-auto px-4 prose prose-sm text-haicha">
          <h2>個人情報の取り扱いについて</h2>
          <p>三十日珈琲（以下「当店」）は、お客様の個人情報の重要性を認識し、以下のとおりプライバシーポリシーを定め、個人情報の保護に努めます。</p>

          <h3>1. 収集する情報</h3>
          <p>当店は、以下の場合に個人情報を収集することがあります。</p>
          <ul>
            <li>焙煎体験のご予約時（お名前、メールアドレス、電話番号）</li>
            <li>オンラインショップでのご注文時（お名前、住所、メールアドレス、電話番号、お届け先のお名前・住所など）</li>
            <li>フォームでのお問い合わせ時（お名前、メールアドレス、電話番号、お問い合わせ内容）</li>
            <li>ケータリングや出張焙煎のご相談時（お届け先や会場の住所、ご希望の日時など）</li>
            <li>LINEでのお問い合わせ時（LINEで表示されるお名前、メッセージでお知らせいただいた情報）</li>
            <li>ギフトチケットの購入・ご予約・お問い合わせでお知らせいただいた贈り先のお名前、メールアドレス、贈るメッセージ、体験希望日など</li>
          </ul>

          <h3>2. 利用目的</h3>
          <p>収集した個人情報は、以下の目的で利用いたします。</p>
          <ul>
            <li>焙煎体験の予約確認・ご連絡</li>
            <li>商品の発送・配送に関するご連絡</li>
            <li>お問い合わせへの回答と、ご依頼いただいたサービスの手配</li>
            <li>配信に同意されたお客様への商品や営業のお知らせ。配信はメール内のリンクから停止できます。</li>
            <li>サービス向上のための分析（個人を特定しない統計データとして）</li>
          </ul>

          <h3>3. 第三者提供</h3>
          <p>当店は、法令に基づく場合を除き、お客様の同意なく個人情報を第三者に提供することはありません。ただし、商品の配送に必要な範囲で配送業者に情報を提供する場合があります。</p>

          <h3>4. 外部サービスの利用</h3>
          <ul>
            <li>Stripe（決済）。カード情報はStripeの決済画面で取り扱い、当店ではカード番号を直接保持しません。</li>
            <li>Googleのメールサービス（お問い合わせの受付・返信、注文や予約の確認などのメール送信）。</li>
            <li>Notion（お問い合わせ・予約の記録）とGoogle カレンダー（予約日時の管理）。</li>
            <li>Cloudflare上の注文管理サービス（ご注文とお届け先の記録）。</li>
          </ul>

          <h3>5. アクセス解析</h3>
          <p>当サイトでは、使いやすさの改善のため、Google アナリティクスでCookieなどを用いて閲覧状況を集計します。</p>

          <h3>6. お問い合わせ</h3>
          <p>個人情報の取り扱いに関するお問い合わせは、misocacoffee@gmail.com までご連絡ください。</p>

          <h3 id="management-login">7. 運営担当者の管理ログインメール</h3>
          <p>この項目は店舗運営に使うログインメールについてのご案内です。運営担当者を登録する際は、そのメールアドレスと識別情報を、本人確認と担当権限の照合に利用します。お買い物やご予約に、この管理用ログインは必要ありません。</p>
          <p>ログインメールの配送には、当店が認可したGoogleアカウントとGmail APIの送信専用権限を利用します。登録された運営担当者の宛先とログインリンクを、メールの作成・配送のためにGoogleへ送ります。この接続では受信箱の閲覧、連絡先やカレンダーへのアクセスを求めません。Googleへの接続を認可するのは当店の差出人アカウントであり、受取人のGmailへのアクセスを求めるものではありません。</p>
          <p>Googleの認可情報はサーバー側で保護し、公開ソースやブラウザに含めません。Google APIから得た情報を広告目的に利用したり、販売したり、汎用AIモデルの学習に利用したりしません。Googleから受け取った情報の利用と他のアプリへの転送は、Limited Use要件を含む<a href="https://developers.google.com/terms/api-services-user-data-policy" className="underline underline-offset-4">Google API Services User Data Policy</a>に従います。</p>
          <p>差出人のGoogleアカウントで、対象アプリへのアクセスを取り消すと送信専用接続を停止できます。保存済みの認可情報や運営担当者の登録の削除については、上記の連絡先へお問い合わせください。接続の停止後は新しいログインメールを送れなくなるため、復旧方法もあわせて確認します。現在の接続と運営者登録の確認をせず、自動で登録し直すことはありません。</p>
          <p>機能の概要は<a href="/management-login-info" className="underline underline-offset-4">管理ログインメールについて</a>をご覧ください。</p>

          <p className="text-xs text-haicha mt-8">制定日：2025年1月1日　改定日：2026年12月5日</p>
        </div>
      </section>
    </>
  );
}
