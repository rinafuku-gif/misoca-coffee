import type { Metadata } from "next";
import { RoastDiagnosisForm } from "@/features/roast-diagnosis/RoastDiagnosisForm";
import { siteOrigin } from "@/shared/seo/site-entities";
import { PageHero } from "@/shared/ui/PageHero";

const title = "焙煎の好み診断";
const description = "好きな香りや口あたりから、焙煎体験で使う生豆や、ショップで買う豆を選びましょう。";
const image = "/images/experience/roaster-machine.jpg";
const url = `${siteOrigin}/shindan`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: { title: `${title} | 三十日珈琲`, description, url, images: [image], locale: "ja_JP", type: "website" },
  twitter: { card: "summary_large_image", title: `${title} | 三十日珈琲`, description, images: [image] },
};

export default function RoastDiagnosisPage() {
  return (
    <>
      <PageHero title="Roast Diagnosis" subtitle={title} description={description} image={image} compact />
      <section aria-label={title} className="mx-auto max-w-4xl px-4 py-8 md:px-8 md:py-14">
        <RoastDiagnosisForm />
      </section>
    </>
  );
}
