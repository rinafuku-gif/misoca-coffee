import { purchaserGiftHandoffEnabled } from "@/features/shop/gift-delivery";
import { lineAccount } from "@/shared/ui/social-accounts";

export function ExperienceTicketUsage() {
  return <div className="text-left text-sm text-haicha">
    <ol className="list-decimal space-y-3 pl-6 leading-loose marker:text-karekusa">
      <li>購入者のメールに電子チケットが届きます。{purchaserGiftHandoffEnabled
        ? "チケット画面から発行した贈る用のリンクを、LINEやメールなどでお相手に渡せます。"
        : "贈り方は公式LINEかメールでご相談ください。"}</li>
      <li>届いたチケットから、公開中の空き日時を予約できます。</li>
      <li>ほかの日程は、<a href={lineAccount.href} target="_blank" rel="noopener noreferrer"
        className="text-karekusa underline underline-offset-4">公式LINE</a>か<a href="mailto:misocacoffee@gmail.com"
        className="text-karekusa underline underline-offset-4">メール</a>でご相談ください。</li>
    </ol>
    <p className="mt-4">有効期限は購入日から6か月です。期限内にご予約ください。</p>
  </div>;
}
