"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import type { z } from "zod";
import type { experienceDateRequestSchema } from "../experience-date-request";

type Input = z.input<typeof experienceDateRequestSchema>;
type Choice = { day: string; start: string };
const emptyChoice = (): Choice => ({ day: "", start: "" });

export function ExperienceDateChoice({
  availableDates, ticket, kind, maxGuests, lineLinked, submit,
}: {
  availableDates: ReactNode;
  ticket: string;
  kind: Input["kind"];
  maxGuests: number;
  lineLinked: boolean;
  submit(input: Input): Promise<boolean>;
}) {
  const [mode, setMode] = useState<"available" | "request">("available");
  const [dates, setDates] = useState<Choice[]>([emptyChoice()]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<"none" | "received" | "failed">("none");
  const [pending, setPending] = useState<Input>();
  const button = "min-h-11 border border-karekusa/40 px-4 py-2 text-sm text-karekusa aria-pressed:bg-karekusa aria-pressed:text-white";

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || result === "received") return;
    const data = new FormData(event.currentTarget);
    const input: Input = pending ?? {
      kind, ticket, requestId: crypto.randomUUID(), candidates: dates,
      guests: Number(data.get("guests")), channel: data.get("channel") === "line" ? "line" : "email",
      contact: { realName: String(data.get("name") ?? ""), email: String(data.get("email") ?? "") },
      note: String(data.get("note") ?? ""),
    };
    setPending(input);
    setSending(true);
    try { setResult(await submit(input) ? "received" : "failed"); }
    catch { setResult("failed"); }
    finally { setSending(false); }
  }

  if (result === "received") return <p role="status">希望日を受け付けました。確定日時はお店からご連絡します。</p>;

  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2">
      <button className={button} type="button" aria-pressed={mode === "available"} disabled={sending}
        onClick={() => setMode("available")}>空いている日から予約する</button>
      <button className={button} type="button" aria-pressed={mode === "request"} disabled={sending}
        onClick={() => setMode("request")}>希望日をリクエストする</button>
    </div>
    {mode === "available" && availableDates}
    {mode === "request" && <form onSubmit={request} className="space-y-4 text-sm">
      <fieldset disabled={sending || !!pending} className="space-y-3">
        <legend className="mb-2 font-medium">希望日時（最大3つ）</legend>
        {dates.map((choice, index) => <div className="grid gap-2 sm:grid-cols-2" key={index}>
          <label>候補{index + 1}の日付
            <input className="block min-h-11 w-full border px-3" type="date" required value={choice.day}
              onChange={event => setDates(previous => previous.map((row, i) => i === index ? { ...row, day: event.target.value } : row))} />
          </label>
          <label>開始時刻
            <input className="block min-h-11 w-full border px-3" type="time" required value={choice.start}
              onChange={event => setDates(previous => previous.map((row, i) => i === index ? { ...row, start: event.target.value } : row))} />
          </label>
        </div>)}
        {dates.length < 3 && <button type="button" className={button} onClick={() => {
          setDates(previous => [...previous, emptyChoice()]);
        }}>候補を追加</button>}
        {dates.length > 1 && <button type="button" className={button} onClick={() => {
          setDates(previous => previous.slice(0, -1));
        }}>最後の候補を外す</button>}
        <label className="block">人数<input name="guests" type="number" required min={1} max={maxGuests} defaultValue={1} className="block min-h-11 w-full border px-3" /></label>
        <label className="block">氏名<input name="name" required autoComplete="name" className="block min-h-11 w-full border px-3" /></label>
        <label className="block">メールアドレス<input name="email" type="email" required autoComplete="email" className="block min-h-11 w-full border px-3" /></label>
        <label className="block">連絡手段<select name="channel" className="block min-h-11 w-full border px-3">
          <option value="email">メール</option>{lineLinked && <option value="line">LINE</option>}
        </select></label>
        <label className="block">ひとこと（任意）<textarea name="note" maxLength={500} className="block w-full border px-3 py-2" /></label>
      </fieldset>
      {result === "failed" && <p role="alert">受付を確認できませんでした。同じ内容でもう一度お試しください。</p>}
      <button type="submit" disabled={sending} className="min-h-11 bg-gold px-5 py-2 text-sumi">{sending ? "受付を確認中…" : "希望日を送る"}</button>
    </form>}
  </div>;
}
