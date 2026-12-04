import { shareMetadata } from "@/shared/seo/share-metadata";

export const metadata = shareMetadata({
  title: "ニュース・コラム",
  description: "三十日珈琲からのお知らせや、上野原の暮らし、コーヒーと産地の話をお届けします。",
  image: "/images/hero/hero-interior-atmosphere.jpg",
});

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return children;
}
