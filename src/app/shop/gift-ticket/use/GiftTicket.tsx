"use client";

import { giftCancellationCopy } from "@/features/shop/gift-cancellation-copy";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { giftRequestSchema, giftTicketResponseSchema, giftTokenSchema } from "@/features/shop/gift-ticket-contract";
import { postPurchase } from "@/features/shop/purchase-catalog";
import { purchaseUi } from "@/features/shop/components/purchase-ui";
import { experienceBookingContact } from "@/features/reservation/experience-reminders";
import { chatUrl } from "@/app/line/guide";

const statusText = {
  open: "予約受付中", requested: "日程を受付済み。お店からの確定案内をお待ちください。",
  confirmed: "予約確定", changing: "日程変更を確認中です。お店からの確定案内をお待ちください。", used: "使用済み", expired: "有効期限切れ",
  canceled: "予約は取り消されました。",
  held: "確認中です。お店にお問い合わせください。", void: "この券はご利用いただけません。",
};
type Ticket = z.infer<typeof giftTicketResponseSchema>;
type Input = z.infer<typeof giftRequestSchema>;
const field = "mt-1 block min-h-11 w-full rounded-sm border border-usuzumi bg-kominka-white px-3 py-2 text-base";
const unavailable = "チケットを確認できませんでした。受け取ったリンクから開くか、お店にお問い合わせください。";

export function GiftTicket({ initialToken }: { initialToken?: string } = {}) {
  const token = useRef<string | null>(initialToken ?? null);
  const pending = useRef<Extract<Input, { action: "request" }> | null>(null);
  const submitting = useRef(false);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [choice, setChoice] = useState("");
  const [guests, setGuests] = useState(2);
  const [lineTrialAllowed,setLineTrialAllowed] = useState(false);
  const [lineBusy, setLineBusy] = useState(false);
  const [changeChoice,setChangeChoice] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [proxy, setProxy] = useState<"" | "purchaser" | "attendee">("");

  async function issueGift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.current || transferBusy) return;
    const fields = new FormData(event.currentTarget);
    setTransferBusy(true);
    setNotice("");
    try {
      const reply = await postPurchase("gift-handoff", { action:"issue", ticket:token.current,
        sender:fields.get("sender"), message:fields.get("message") });
      const link = giftTokenSchema.safeParse(reply.body?.link);
      if (!reply.ok || !link.success) throw Error("GIFT_HANDOFF_UNAVAILABLE");
      setShareUrl(new URL("/shop/gift-ticket/use#gift=" + link.data, location.origin).href);
    } catch { setNotice("贈るリンクを発行できませんでした。券の状態を確認してください。"); }
    finally { setTransferBusy(false); }
  }
  async function changeBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = ticket?.changeSlots?.[Number(changeChoice)];
    if (!changeChoice || !selected || !token.current || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setNotice("");
    try {
      const changed = await update({action:"change",token:token.current,slot:selected});
      setTicket(changed);
      setChangeChoice("");
      setNotice("日程を変更しました。");
    } catch { setNotice("変更を確定できませんでした。同じ日時で再確認するか、お店にご相談ください。"); }
    finally { submitting.current=false; setBusy(false); }
  }

  async function connectLine() {
    if (!token.current || lineBusy) return;
    setLineBusy(true);
    try {
      const result = await postPurchase("gift-line-issue", { token:token.current });
      const parsed = giftTokenSchema.safeParse(result.body?.challenge);
      if (!result.ok || !parsed.success) throw Error("LINE_LINK_UNAVAILABLE");
      location.assign("https://liff.line.me/2013008894-eY4RKeNu#claim="+parsed.data);
    } catch { setNotice("LINEを開けませんでした。このページで予約を確認できます。"); }
    finally { setLineBusy(false); }
  }

  async function update(input: Input) {
    const reply = await postPurchase("gift-ticket", input);
    if (!reply.ok) throw new Error("GIFT_UNAVAILABLE");
    return giftTicketResponseSchema.parse(reply.body);
  }

  useEffect(() => {
    if (!token.current) {
      const parsed = giftTokenSchema.safeParse(new URLSearchParams(location.hash.slice(1)).get("ticket"));
      if (parsed.success) token.current = parsed.data;
      if (location.hash) history.replaceState(history.state, "", location.pathname);
    }
    let active = true;
    if (token.current) {
      const hash = process.env.NEXT_PUBLIC_MISOCA_GIFT_TRIAL_TICKET_SHA256;
      if (hash && /^[a-f0-9]{64}$/.test(hash)) {
        void crypto.subtle.digest("SHA-256",new TextEncoder().encode(token.current)).then(bytes => {
          const hex = Array.from(new Uint8Array(bytes),byte => byte.toString(16).padStart(2,"0")).join("");
          if (active) setLineTrialAllowed(hex === hash);
        }).catch(() => { if (active) setLineTrialAllowed(false); });
      }

      void update({ action: "read", token: token.current }).then(value => {
        if (active) { setTicket(value); setGuests(value.purchasedGuests ?? 2); }
      }).catch(() => { if (active) setNotice(unavailable); })
        .finally(() => { if (active) setBusy(false); });
    } else {
      queueMicrotask(() => { if (active) { setBusy(false); setNotice(unavailable); } });
    }
    return () => { active = false; };
  }, []);

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !token.current) return;
    const values = new FormData(event.currentTarget);
    const selected = choice ? ticket?.slots[Number(choice)] : undefined;
    const preference = selected ? { kind: "slot", slot: selected } : {
      kind: "preferred", days: ["day1", "day2", "day3"].map(key => String(values.get(key) ?? "")).filter(Boolean),
    };
    const contact = experienceBookingContact.safeParse({
      realName: values.get("realName"),
      email: proxy === "purchaser" ? "purchaser@example.invalid" : values.get("email"),
    });
    if (!pending.current && !contact.success) {
      setNotice("予約される方の氏名とメールアドレスを入力してください。");
      return;
    }
    const draft = pending.current
      ? giftRequestSchema.safeParse(pending.current)
      : giftRequestSchema.safeParse({ action: "request", token: token.current, requestId: crypto.randomUUID(), guests, preference, contact: contact.data, ...(proxy ? { proxy } : {}) });
    if (!draft.success || draft.data.action !== "request") {
      setNotice("候補を1つ選ぶか、希望日を重複しないように1〜3日入れてください。");
      return;
    }
    submitting.current = true;
    pending.current = draft.data;
    setNotice("");
    setBusy(true);
    try {
      setTicket(await update(draft.data));
      pending.current = null;
    } catch {
      setNotice("受付の結果を確認できませんでした。同じ内容で確認するか、お店にお問い合わせください。");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <>
    {busy && !ticket && <p role="status">チケットを確認しています…</p>}
    {notice && <p role="status" className="mb-4">{notice}</p>}
    {ticket && <>
      <dl className="mb-5 space-y-2 border-y border-usuzumi py-4">
        <div><dt>券番号</dt><dd className="break-all font-mono text-sm">{ticket.code}</dd></div>
        <div><dt>予約申込の期限</dt><dd>{ticket.expiresOn}の終わりまで（日本時間）</dd></div>
        <div><dt>状態</dt><dd>{statusText[ticket.state]}</dd></div>
        {ticket.slot && <div><dt>{ticket.state === "changing" ? "変更前の日時" : "確定した日時"}</dt><dd>{ticket.slot.day} {ticket.slot.start}（日本時間）</dd></div>}
      </dl>
      {ticket.message && <p className="mb-4 whitespace-pre-wrap break-words">{ticket.message}</p>}
      {ticket.preparationUrl && <p className="mb-4">
        <a href={ticket.preparationUrl} className="font-medium text-karekusa underline underline-offset-4">事前フォームを記入する</a>
      </p>}
      {(ticket.state === "open" || ticket.state === "requested" || ticket.state === "confirmed") &&
        <div className="mb-6 space-y-2 print:hidden">
          <a className={purchaseUi.secondary} href={chatUrl} target="_blank" rel="noopener noreferrer">公式LINEを開く</a>
          <p className="text-sm text-haicha">LINEでお店に相談できます。日程はこの予約画面で選べます。</p>
        </div>}
      {!initialToken && (ticket.state === "open" || ticket.state === "confirmed") && (process.env.NEXT_PUBLIC_MISOCA_GIFT_LINE_MODE === "isolated-v1" || lineTrialAllowed) &&
        <button className={purchaseUi.secondary} type="button" disabled={lineBusy} onClick={() => void connectLine()}>{ticket.state === "confirmed" ? "確定した予約をLINEにつなぐ" : "LINEで確認して予約に進む"}</button>}
      {!initialToken && ticket.state === "confirmed" && token.current && (process.env.NEXT_PUBLIC_MISOCA_GIFT_LINE_MODE === "isolated-v1" || lineTrialAllowed) &&
        <a className={purchaseUi.secondary} href={"https://liff.line.me/2013008894-eY4RKeNu#ticket="+token.current}>引換済みの予約をLINEで確認する</a>}
      <button type="button" className={`${purchaseUi.secondary} mb-6 print:hidden`} onClick={() => window.print()}>チケットを印刷する</button>
      {ticket.canGift && <details className="mb-6 space-y-3 print:hidden">
        <summary className="cursor-pointer font-medium">ギフトとして贈る</summary>
        <form className="space-y-3" onSubmit={issueGift}>
          <label className="block">贈り主のお名前<input name="sender" required maxLength={40} className={field} /></label>
          <label className="block">ひとこと<textarea name="message" maxLength={300} className={field} /></label>
          <button type="submit" disabled={transferBusy} className={purchaseUi.secondary}>{shareUrl ? "新しいリンクを発行する" : "贈る用のリンクを発行する"}</button>
        </form>
        {shareUrl && <div className="space-y-2">
          <label className="block">贈る用のリンク<input readOnly value={shareUrl} className={field} /></label>
          <button type="button" className={purchaseUi.secondary} onClick={() => void navigator.clipboard.writeText(shareUrl)
            .then(() => setNotice("リンクをコピーしました。"), () => setNotice("リンク欄からコピーしてください。"))}>リンクをコピー</button>
          <p>受け取られた券は購入者の画面から予約できなくなります。再発行すると前のリンクは無効になります。</p>
        </div>}
      </details>}
      {ticket.state === "open" && <form className="space-y-4 print:hidden" onSubmit={request}>
        <h2 className="font-serif text-lg text-konsumi">日程を申し込む</h2>
        <fieldset disabled={busy || pending.current !== null} className="space-y-3">
          {ticket.canGift && <label className="block">代理で予約する場合の連絡先
            <select className={field} value={proxy} onChange={event => {
              const value = event.currentTarget.value;
              setProxy(value === "purchaser" || value === "attendee" ? value : "");
            }}>
              <option value="">通常の予約</option>
              <option value="purchaser">購入者に案内を送る</option>
              <option value="attendee">体験に来る方に案内を送る</option>
            </select>
          </label>}
          <label className="block">{proxy ? "当日体験に来る方の氏名" : "予約される方の氏名"}
            <input className={field} name="realName" autoComplete="name" maxLength={120} required />
          </label>
          {proxy !== "purchaser" && <label className="block">予約される方のメールアドレス
            <input className={field} name="email" type="email" autoComplete="email" maxLength={254} required />
          </label>}
          {ticket.availability === "unknown" && <p>空き枠を取得できませんでした。希望日をお知らせください。</p>}
          {ticket.availability === "known" && !ticket.slots.length && <p>表示できる空き枠がありません。希望日をお知らせください。</p>}
          {ticket.slots.length > 0 && <label className="block">候補日時（日本時間）
            <select className={field} value={choice} onChange={event => setChoice(event.target.value)}>
              <option value="">自分で希望日を入れる</option>
              {ticket.slots.map((slot, index) => <option key={`${slot.day} ${slot.start}`} value={index}>{slot.day} {slot.start}</option>)}
            </select>
          </label>}
          {!choice && ["day1", "day2", "day3"].map((name, index) => <label key={name} className="block">
            第{index + 1}希望日{index > 0 ? "（任意）" : ""}
            <input className={field} type="date" name={name} required={index === 0} />
          </label>)}
          <label className="block">参加人数
            <select className={field} value={guests} onChange={event => setGuests(Number(event.target.value))}>
              {Array.from({length:ticket.purchasedGuests ?? 2},(_,index)=>index+1).map(count => <option key={count} value={count}>{count}名</option>)}
            </select>
          </label>
          <p className="text-sm text-haicha">
            {ticket.purchasedGuests ? `このチケットは${ticket.purchasedGuests}名までご利用いただけます。` :
              "1枚で2名まで。3名以上をご希望の場合はお店にお問い合わせください。"}
          </p>
        </fieldset>
        <button className={purchaseUi.primary} disabled={busy}>{pending.current ? "同じ内容で受付を確認する" : "この内容で申し込む"}</button>
      </form>}
      {(ticket.state === "confirmed" || ticket.state === "changing") && Boolean(ticket.changeSlots?.length) && <form onSubmit={changeBooking} className="space-y-3 print:hidden">
        <label className="block">変更先の日時（日本時間）
          <select className={field} value={changeChoice} onChange={event=>setChangeChoice(event.target.value)} required disabled={busy}>
            <option value="">日時を選ぶ</option>
            {ticket.changeSlots?.map((slot,index)=><option key={slot.day+" "+slot.start} value={String(index)}>{slot.day} {slot.start}</option>)}
          </select>
        </label>
        <button disabled={busy || !changeChoice} className={purchaseUi.primary}>{ticket.state === "changing" ? "変更状況を確認する" : "選んだ日時へ変更する"}</button>
      </form>}
      <p className="mt-4 text-sm text-haicha">使用前は、予約の前日までに日程を1回変更できます。{giftCancellationCopy}</p>
    </>}
    <p className="mt-5 print:hidden"><a href="mailto:misocacoffee@gmail.com" className={purchaseUi.link}>お店にメールで問い合わせる</a></p>
  </>;
}
