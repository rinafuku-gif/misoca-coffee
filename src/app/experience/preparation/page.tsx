import type { Metadata } from "next";
import { PreparationForm } from "./PreparationForm";

export const metadata: Metadata = {
  title: "焙煎体験の事前フォーム",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PreparationPage() {
  return <main className="mx-auto max-w-xl px-6 pb-20 pt-28 text-sumi">
    <h1 className="mb-4 font-serif text-2xl text-konsumi">焙煎体験の事前フォーム</h1>
    <p className="mb-8 text-haicha">体験当日までに必ずご記入ください。</p>
    <PreparationForm />
  </main>;
}
