import type { Metadata } from "next";

export function shareMetadata({ title, description, image }: {
  title: string;
  description: string;
  image: string;
}): Metadata {
  const shareTitle = `${title} | 三十日珈琲`;
  return {
    title,
    description,
    openGraph: {
      title: shareTitle, description, type: "website", locale: "ja_JP",
      siteName: "三十日珈琲 Shared Roasting", images: [image],
    },
    twitter: { card: "summary_large_image", title: shareTitle, description, images: [image] },
  };
}
