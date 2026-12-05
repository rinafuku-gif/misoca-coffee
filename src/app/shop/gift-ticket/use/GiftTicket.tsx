"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { giftRequestSchema, giftTicketResponseSchema, giftTokenSchema } from "@/features/shop/gift-ticket-contract";
import { postPurchase } from "@/features/shop/purchase-catalog";
import { purchaseUi } from "@/features/shop/components/purchase-ui";
import { chatUrl } from "@/app/line/guide";

const statusText = {
  open: "予約受付中", requested: "日程を受付済み。お店からの確定案内をお待ちください。",
  confirmed: "予約確定", changing: "日程変更を確認中です。お店からの確定案内をお待ちください。", used: "使用済み", expired: "有効期限切れ",
  held: "確認中です。お店にお問い合わせください。", void: "この券はご利用いただけません。",
};
type Ticket = z.infer<typeof giftTicketResponseSchema>;
type Input = z.infer<typeof giftRequestSchema>;
const field = "mt-1 block min-h-11 w-full rounded-sm border border-usuzumi bg-kominka-white px-3 py-2 text-base";
const unavailable = "チケットを確認できませんでした。受け取ったリンクから開くか、お店にお問い合わせください。";

export function GiftTicket() {
  const token = useRef<string | null>(null);
  const pending = useRef<Extract<Input, { action: "request" }> | null>(null);
  const submitting = useRef(false);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [choice, setChoice] = useState("");
  const [guests, setGuests] = useState(2);
  const [lineBusy, setLineBusy] = useState(false);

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
      void update({ action: "read", token: token.current }).then(value => {
        if (active) setTicket(value);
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
    const draft = pending.current
      ? giftRequestSchema.safeParse(pending.current)
      : giftRequestSchema.safeParse({ action: "request", token: token.current, requestId: crypto.randomUUID(), guests, preference });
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
      {(ticket.state === "open" || ticket.state === "requested" || ticket.state === "confirmed") &&
        <div className="mb-6 space-y-2 print:hidden">
          <a className={purchaseUi.secondary} href={chatUrl} target="_blank" rel="noopener noreferrer">公式LINEを開く</a>
          <p className="text-sm text-haicha">LINEでお店に相談できます。日程はこの予約画面で選べます。</p>
        </div>}
      {ticket.state === "confirmed" && process.env.NEXT_PUBLIC_MISOCA_GIFT_LINE_MODE === "isolated-v1" &&
        <button className={purchaseUi.secondary} type="button" disabled={lineBusy} onClick={() => void connectLine()}>確定した予約をLINEにつなぐ</button>}
      <button type="button" className={`${purchaseUi.secondary} mb-6 print:hidden`} onClick={() => window.print()}>チケットを印刷する</button>
      {ticket.state === "open" && <form className="space-y-4 print:hidden" onSubmit={request}>
        <h2 className="font-serif text-lg text-konsumi">日程を申し込む</h2>
        <fieldset disabled={busy || pending.current !== null} className="space-y-3">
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
              {[1, 2, 3, 4].map(count => <option key={count} value={count}>{count}名</option>)}
            </select>
          </label>
          <p className="text-sm text-haicha">1枚で2名まで。3名以上は1名追加ごとに4,400円。追加分のお支払い方法は、お店からお伝えします。</p>
        </fieldset>
        <button className={purchaseUi.primary} disabled={busy}>{pending.current ? "同じ内容で受付を確認する" : "この内容で申し込む"}</button>
      </form>}
      <p className="mt-4 text-sm text-haicha">期限までに申し込めば、体験日は期限後でも選べます。使用前はお店に日程変更をご相談いただけます。</p>
    </>}
    <p className="mt-5 print:hidden"><a href="mailto:misocacoffee@gmail.com" className={purchaseUi.link}>お店にメールで問い合わせる</a></p>
  </>;
}
