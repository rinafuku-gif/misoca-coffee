import { RoastDiagnosisForm } from "@/features/roast-diagnosis/RoastDiagnosisForm";

export function RoastDiagnosis() {
  return (
    <section aria-labelledby="roast-diagnosis-heading" className="px-4 py-24 md:px-8 md:py-32">
      <div id="roast-diagnosis" className="mx-auto max-w-4xl scroll-mt-24 border border-usuzumi border-t-2 border-t-gold md:scroll-mt-32">
        <h2 id="roast-diagnosis-heading" className="bg-tsuchikabe px-5 pt-6 font-serif text-xl font-light tracking-wider text-konsumi md:px-8 md:pt-8 md:text-2xl">
          焙煎の好み診断
        </h2>
        <details className="group bg-kominka-white">
          <summary className="flex cursor-pointer list-none flex-col items-start gap-4 bg-tsuchikabe px-5 pt-2 pb-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-karekusa [&::-webkit-details-marker]:hidden md:flex-row md:items-center md:justify-between md:gap-8 md:px-8">
            <span className="max-w-lg text-pretty leading-relaxed text-sumi group-open:hidden">
              好きな香りや口あたりから、体験で使いたい豆と焙煎の目安を見つけましょう。
            </span>
            <span className="inline-flex min-h-11 items-center gap-3 border border-karekusa bg-karekusa px-5 py-2 text-sm font-medium tracking-wide whitespace-nowrap text-kominka-white group-open:bg-kominka-white group-open:text-karekusa">
              <span className="group-open:hidden">診断をはじめる</span>
              <span className="hidden group-open:inline">診断を閉じる</span>
              <svg aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </span>
          </summary>
          <div className="border-t border-usuzumi px-4 pt-7 pb-3 md:px-8 md:pt-10">
            <RoastDiagnosisForm />
            <div className="mt-8 border-t border-usuzumi pt-2 text-center">
              <a href="/shindan" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-karekusa underline underline-offset-4 hover:text-karekusa-dark">
                診断を別タブで開く
              </a>
            </div>
          </div>
        </details>
      </div>
    </section>
  );
}
