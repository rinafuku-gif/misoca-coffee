import type { Metadata } from "next";
import { GiftTicketEntry } from "./GiftTicketEntry";

export const metadata: Metadata = {
  title: "焙煎体験ギフトチケット",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function GiftTicketUsePage() {
  return <main className="mx-auto max-w-xl px-6 pb-20 pt-28 text-sumi print:p-0">
    <h1 className="mb-6 font-serif text-2xl text-konsumi">焙煎体験ギフトチケット</h1>
    <GiftTicketEntry />
  </main>;
}
