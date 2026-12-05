"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { giftTokenSchema } from "@/features/shop/gift-ticket-contract";
import { postPurchase } from "@/features/shop/purchase-catalog";
import { purchaseUi } from "@/features/shop/components/purchase-ui";
import { GiftTicket } from "./GiftTicket";

const previewSchema = z.object({ state: z.literal("available"), sender: z.string(), message: z.string() });

export function GiftTicketEntry() {
  const [view, setView] = useState<"loading" | "ticket" | "gift">("loading");
  const [preview, setPreview] = useState<z.infer<typeof previewSchema>>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [recipientName, setRecipientName] = useState("");
  const [received, setReceived] = useState<string>();
  const link = useRef<string | undefined>(undefined);
  const recipient = useRef<string | undefined>(undefined);

  useEffect(() => {
    const hash = new URLSearchParams(location.hash.slice(1));
    const candidate = giftTokenSchema.safeParse(hash.get("gift"));
    if (!candidate.success && !link.current) { setView("ticket"); return; }
    if (candidate.success) {
      link.current = candidate.data;
      history.replaceState(history.state, "", location.pathname);
    }
    let current = true;
    setView("gift");
    void postPurchase("gift-handoff", { action: "preview", link: link.current }).then(reply => {
      const data = previewSchema.safeParse(reply.body);
      if (!reply.ok || !data.success) throw Error("GIFT_HANDOFF_UNAVAILABLE");
      if (current) setPreview(data.data);
    }).catch(() => {
      if (current) setNotice("このリンクでは受け取れません。贈り主に新しいリンクをご確認ください。");
    });
    return () => { current = false; };
  }, []);

  async function accept() {
    if (!link.current || busy) return;
    recipient.current ??= Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2,"0")).join("");
    setBusy(true);
    setNotice("");
    try {
      const response = await postPurchase("gift-handoff", { action: "accept", link: link.current,
        recipientCredential: recipient.current, recipientName });
      if (!response.ok || response.body?.state !== "accepted") throw Error("GIFT_HANDOFF_UNAVAILABLE");
      setReceived(giftTokenSchema.parse(response.body.ticket));
    } catch { setNotice("受け取りを確認できませんでした。もう一度お試しください。"); }
    finally { setBusy(false); }
  }

  if (received) return <>
    <p className="mb-4" role="status">チケットを受け取りました。</p>
    <a className={purchaseUi.secondary} href={"/shop/gift-ticket/use#ticket=" + received}>予約用リンクを保存する</a>
    <GiftTicket initialToken={received} />
  </>;
  if (view === "ticket") return <GiftTicket />;
  return <div className="space-y-4">
    {preview ? <>
      <p>{preview.sender}さんから焙煎体験チケットが届きました。</p>
      {preview.message && <p className="whitespace-pre-wrap break-words">{preview.message}</p>}
      <p>三十日珈琲でコーヒーの焙煎とテイスティングを楽しめる、2名までの体験です。</p>
      <p>受け取ったチケットから空いている日時を選べます。ほかの日程は公式LINEかメールでご相談ください。</p>
      <label className="block">お名前
        <input className="mt-1 block min-h-11 w-full rounded-sm border border-usuzumi px-3" maxLength={40}
          autoComplete="name" value={recipientName} onChange={event => setRecipientName(event.target.value)} />
      </label>
      <button type="button" className={purchaseUi.primary} disabled={busy || !recipientName.trim()} onClick={() => void accept()}>チケットを受け取る</button>
    </> : !notice && <p role="status">チケットを確認しています…</p>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
