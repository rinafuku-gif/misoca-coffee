import type { Metadata } from "next";
import { GiftLineClaim } from "./GiftLineClaim";
export const metadata: Metadata = { title:"焙煎体験ギフト予約をLINEにつなぐ", robots:{index:false,follow:false}, referrer:"no-referrer" };
export default function GiftLinePage() {
  return <main className="mx-auto max-w-xl px-6 pb-20 pt-28 text-sumi">
    <h1 className="mb-4 font-serif text-2xl text-konsumi">焙煎体験ギフト予約をLINEにつなぐ</h1>
    <GiftLineClaim />
  </main>;
}
