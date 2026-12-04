import { shareMetadata } from "@/shared/seo/share-metadata";
import { CancelPageContent } from "./CancelPageContent";

export const metadata = shareMetadata({
  title: "焙煎体験の予約キャンセル",
  description: "三十日珈琲の焙煎体験のご予約をキャンセルする方法と、お困りのときのご連絡先をご案内します。",
  image: "/images/experience/roasting-hands.jpg",
});

export default async function CancelPage({ searchParams }: {
  searchParams: Promise<{ eventId?: string | string[]; token?: string | string[] }>;
}) {
  const { eventId, token } = await searchParams;
  return (
    <CancelPageContent
      eventId={typeof eventId === "string" ? eventId.trim() : ""}
      token={typeof token === "string" ? token.trim() : ""}
    />
  );
}
