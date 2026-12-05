import { giftCancellationCopy } from "@/features/shop/gift-cancellation-copy";
import Image from "next/image";
import Link from "next/link";
import { ScrollReveal } from "@/shared/ui/ScrollReveal";

import { lineAccount } from "@/shared/ui/social-accounts";
import { shareMetadata } from "@/shared/seo/share-metadata";
import { GiftAvailability } from "./GiftAvailability";
import { GiftPurchase } from "./GiftPurchase";

export const metadata = shareMetadata({
  title: "焙煎体験ギフトチケット",
  description: "三十日珈琲の古民家で楽しむ焙煎体験の電子チケット。ご自身用にも、贈り物にもお使いいただけます。",
  image: "/images/experience/gallery-1.jpg",
});

export default function GiftTicketPage() {
  return (
    <>
      {/* Hero */}
      <section className="pt-28 md:pt-36 pb-16 md:pb-20 overflow-hidden">
        <div className="max-w-5xl mx-auto px-4 md:px-8">
          <ScrollReveal>
            <Link
              href="/shop"
              className="inline-flex min-h-11 items-center gap-2 text-xs text-haicha hover:text-gold tracking-wide transition-colors mb-10"
            >
              <span className="text-base">&larr;</span> ショップに戻る
            </Link>
          </ScrollReveal>

          <div className="flex flex-col md:flex-row gap-10 md:gap-14">
            {/* Image */}
            <ScrollReveal direction="left" className="w-full md:w-1/2">
              <div className="relative aspect-[4/3] rounded-sm overflow-hidden">
                <Image
                  src="/images/experience/gallery-1.jpg"
                  alt="焙煎体験ギフトチケット"
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 50vw"
                  priority
                />
              </div>
            </ScrollReveal>

            {/* Product Info */}
            <ScrollReveal direction="right" delay={0.15} className="w-full md:w-1/2">
              <p className="text-[10px] tracking-[0.5em] text-gold/70 font-light uppercase mb-3">
                Gift Ticket
              </p>
              <h1 className="font-serif text-2xl md:text-3xl text-konsumi tracking-wider font-light mb-4 leading-[1.5]">
                焙煎体験ギフトチケット
              </h1>

              <p className="text-4xl font-light text-gold mb-2">
                ¥8,800
                <span className="text-sm text-haicha ml-2">（税込）</span>
              </p>
              <p className="text-xs text-haicha mb-8">
                電子チケット・2名まで
              </p>

              <p className="text-sm text-haicha leading-[2] tracking-wide mb-8">
                古民家で楽しむコーヒー焙煎体験です。ご自身用にも、贈り物にもお使いいただけます。
              </p>

              <GiftPurchase />
              <p className="mb-5 text-sm text-haicha">{giftCancellationCopy}</p>
              <GiftAvailability />

            </ScrollReveal>
          </div>
        </div>
      </section>

      <section className="bg-tsuchikabe py-20 md:py-28 overflow-hidden" aria-labelledby="gift-how-to">
        <div className="max-w-3xl mx-auto px-4 md:px-8">
          <ScrollReveal>
            <h2 id="gift-how-to" className="font-serif text-xl md:text-2xl text-center text-konsumi tracking-wider font-light mb-6">
              使い方
            </h2>
            <div className="w-16 h-px bg-gold mx-auto mb-10" />
          </ScrollReveal>
          <ScrollReveal delay={0.15}>
            <div className="bg-white rounded-sm p-6 md:p-10">
              <ol className="list-decimal space-y-4 pl-6 text-sm text-haicha leading-[2] tracking-wide marker:text-karekusa">
                <li>購入すると、電子チケットがメールで届きます。贈る場合は、相手のメールアドレスへ直接届けることもできます。</li>
                <li>届いたチケットを開くと、公開中の空き日時をその場で予約できます。</li>
                <li>ほかの日程をご希望の場合は、<a href={lineAccount.href} target="_blank" rel="noopener noreferrer"
                  className="text-karekusa underline underline-offset-4">公式LINE</a>か<a href="mailto:misocacoffee@gmail.com"
                  className="text-karekusa underline underline-offset-4">メール</a>でご相談ください。</li>
              </ol>
              <p className="mt-6 text-sm text-haicha">有効期限は購入日から6か月です。期限内にご予約ください。</p>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Experience Content */}
      <section className="py-20 md:py-28 overflow-hidden">
        <div className="max-w-3xl mx-auto px-4 md:px-8">
          <ScrollReveal>
            <p className="text-[11px] tracking-[0.5em] text-gold/70 font-light text-center mb-6 uppercase">
              Experience
            </p>
            <h2 className="font-serif text-xl md:text-2xl text-center text-konsumi tracking-wider font-light mb-6">
              体験の流れ
            </h2>
            <div className="w-16 h-px bg-gold mx-auto mb-14" />
          </ScrollReveal>

          <ScrollReveal delay={0.15}>
            <div className="space-y-6">
              {[
                { step: 1, title: "生豆の選定", desc: "好みや興味に合わせて、焙煎する生豆を一緒に選びます。" },
                { step: 2, title: "焙煎についてのレクチャー", desc: "コーヒー焙煎の基礎を、知識レベルに合わせてお伝えします。" },
                { step: 3, title: "焙煎 1回目（レクチャー付き）", desc: "焙煎機の操作方法を説明しながら、一緒に焙煎します。" },
                { step: 4, title: "焙煎 2回目（サポートあり）", desc: "2回目はご自身で焙煎。サポートしながら見守ります。" },
                { step: 5, title: "焙煎豆の試飲", desc: "焙煎したての豆をドリップして、味わいを確かめます。" },
              ].map((item) => (
                <div key={item.step} className="flex gap-6 items-start">
                  <span className="flex-shrink-0 w-10 h-10 rounded-full border border-gold/30 text-gold text-sm flex items-center justify-center font-light">
                    {item.step}
                  </span>
                  <div className="pt-1.5">
                    <h3 className="font-serif text-base text-konsumi tracking-wider font-light mb-1">
                      {item.title}
                    </h3>
                    <p className="text-sm text-haicha leading-[2] tracking-wide">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-sm text-haicha mt-8 leading-[2] tracking-wide">
              （1）〜（5）まで 約90分
            </p>
          </ScrollReveal>
        </div>
      </section>

      {/* What's Included */}
      <section className="bg-tsuchikabe py-20 md:py-28 overflow-hidden">
        <div className="max-w-3xl mx-auto px-4 md:px-8">
          <ScrollReveal>
            <p className="text-[11px] tracking-[0.5em] text-gold/70 font-light text-center mb-6 uppercase">
              Included
            </p>
            <h2 className="font-serif text-xl md:text-2xl text-center text-konsumi tracking-wider font-light mb-6">
              含まれるもの
            </h2>
            <div className="w-16 h-px bg-gold mx-auto mb-14" />
          </ScrollReveal>

          <ScrollReveal delay={0.15}>
            <div className="grid sm:grid-cols-3 gap-6">
              {[
                { title: "レッスン", desc: "焙煎機の使い方を含むレクチャー" },
                { title: "用具一式貸出", desc: "焙煎に必要な器具はすべてご用意" },
                { title: "生豆 500g", desc: "250g×2回焙煎。焼き上がった約400gの焙煎豆はすべてお持ち帰り" },
              ].map((item) => (
                <div key={item.title} className="bg-white rounded-sm p-6 text-center">
                  <h3 className="font-serif text-base text-konsumi tracking-wider font-light mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-haicha leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.25}>
            <div className="mt-10 bg-white rounded-sm p-8">
              <h3 className="font-serif text-base text-konsumi tracking-wider font-light mb-4">
                同伴について
              </h3>
              <ul className="space-y-3 text-sm text-haicha leading-[2] tracking-wide">
                <li className="flex items-start gap-3">
                  <span className="w-4 h-px bg-gold/50 flex-shrink-0 mt-3" />
                  同伴者1名までは追加料金なし。贈り主の方もご一緒に体験いただけます。
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-4 h-px bg-gold/50 flex-shrink-0 mt-3" />
                  3名以上の場合は、1名追加につき +¥4,400 を頂戴いたします。
                </li>
              </ul>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Location */}
      <section className="py-20 md:py-28 overflow-hidden">
        <div className="max-w-3xl mx-auto px-4 md:px-8">
          <ScrollReveal>
            <p className="text-[11px] tracking-[0.5em] text-gold/70 font-light text-center mb-6 uppercase">
              Location
            </p>
            <h2 className="font-serif text-xl md:text-2xl text-center text-konsumi tracking-wider font-light mb-6">
              体験場所
            </h2>
            <div className="w-16 h-px bg-gold mx-auto mb-14" />
          </ScrollReveal>

          <ScrollReveal delay={0.15}>
            <div className="bg-white rounded-sm p-8 md:p-10">
              <h3 className="font-serif text-lg text-konsumi tracking-wider font-light mb-4">
                三十日珈琲
              </h3>
              <p className="text-sm text-haicha leading-[2] tracking-wide mb-6">
                山梨県上野原市松留939
              </p>
              <ul className="space-y-3 text-sm text-haicha leading-[2] tracking-wide mb-8">
                <li className="flex items-start gap-3">
                  <span className="w-4 h-px bg-gold/50 flex-shrink-0 mt-3" />
                  東京から約1時間、JR中央線 上野原駅より徒歩30分
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-4 h-px bg-gold/50 flex-shrink-0 mt-3" />
                  無料駐車場あり
                </li>
              </ul>
              <a
                href="https://maps.app.goo.gl/6vi6JLqVkv5AF26R6?g_st=ic"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-sm text-gold hover:text-gold/70 tracking-wide transition-colors"
              >
                Google Mapで見る
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </a>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="bg-konsumi py-20 md:py-24 overflow-hidden">
        <div className="max-w-3xl mx-auto px-4 md:px-8 text-center">
          <ScrollReveal>
            <h2 className="font-serif text-xl md:text-2xl text-white tracking-wider font-light mb-6">
              ご自身にも、大切な方にも
            </h2>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <a href="#gift-purchase" className="inline-flex min-h-11 items-center justify-center bg-gold px-8 py-4 text-xs tracking-[0.2em] text-sumi hover:bg-gold-dark">
                チケットの購入へ
              </a>
              <Link
                href="/shop"
                className="inline-flex items-center justify-center gap-2 border border-white/30 text-white/80 hover:text-white hover:border-white/50 px-8 py-4 text-xs tracking-[0.2em] transition-all duration-500"
              >
                ショップに戻る
              </Link>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </>
  );
}
