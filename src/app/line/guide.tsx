import type { ReactNode } from "react";

export const chatUrl = "https://lin.ee/ihDBxM8";
export function lineMessageUrl(message: string) {
  return "https://line.me/R/oaMessage/" + encodeURIComponent("@510eoliw") + "/?" + encodeURIComponent(message);
}

export function LineGuide({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mx-auto max-w-xl px-6 pb-16 pt-28 md:pb-24 md:pt-36" aria-labelledby="line-guide-title">
    <h1 id="line-guide-title" className="mb-8 font-serif text-3xl font-light tracking-wider text-konsumi md:text-4xl">{title}</h1>
    <div className="space-y-6 leading-relaxed tracking-wide">{children}</div>
  </section>;
}

export const mainLink = "inline-flex min-h-11 items-center justify-center border border-karekusa bg-karekusa px-5 py-2.5 text-sm text-white transition-colors hover:bg-karekusa-dark";
export const minorLink = "inline-flex min-h-11 items-center justify-center border border-karekusa px-5 py-2.5 text-sm text-karekusa transition-colors hover:bg-tsuchikabe";
