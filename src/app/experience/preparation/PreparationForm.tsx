"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { preparationQuestions } from "@/features/reservation/experience-preparation";

const selectClass = "mt-2 w-full rounded-sm border border-usuzumi bg-white px-3 py-3";
type FormState = "loading" | "ready" | "busy" | "invalid" | "saved" | "error";

export function PreparationForm() {
  const [state, setState] = useState<FormState>("loading");
  const [unsubscribePath,setUnsubscribePath] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const link = useRef("");
  const consentAttempt = useRef("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    link.current = params.get("form") ?? "";
    setState(/^[A-Za-z0-9_-]{40,512}$/.test(link.current) ? "ready" : "invalid");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setState("busy");
    if (fields.get("newsletter") === "yes") consentAttempt.current ||= crypto.randomUUID();
    try {
      const response = await fetch("/api/reservation/preparation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: link.current,
          ...(fields.get("newsletter") === "yes" ? { newsletter: consentAttempt.current } : {}),
          answers: {
            frequency: fields.get("frequency"),
            roastedBefore: fields.get("roastedBefore") === "yes",
            preferences: Object.fromEntries(preparationQuestions.map(({field}) => [field,fields.get(field)])),
            note: fields.get("note"),
          },
        }),
      });
      if ([403, 404, 410].includes(response.status)) return setState("invalid");
      if (!response.ok) throw Error();
      const result: { diagnosis: { title: string }; unsubscribePath?:string } = await response.json();
      setDiagnosis(result.diagnosis.title);
      if (result.unsubscribePath) setUnsubscribePath(result.unsubscribePath);
      setState("saved");
      window.history.replaceState(null, "", window.location.pathname);
    } catch {
      setState("error");
    }
  }

  if (state === "loading") return <p role="status">フォームを準備しています。</p>;
  if (state === "invalid") return <p role="status">予約のご案内にある事前フォームのリンクをご確認ください。</p>;
  if (state === "saved") return <section className="rounded-sm border border-usuzumi p-5" role="status">
    <h2 className="font-serif text-lg text-konsumi">回答を受け付けました</h2>
    <p className="mt-3">焙煎の好み診断　{diagnosis}</p>
    {unsubscribePath && <a className="underline" href={unsubscribePath}>お知らせメールの配信を停止する</a>}
  </section>;

  return <form onSubmit={submit} className="space-y-6">
    <label className="block">コーヒーを飲む頻度
      <select name="frequency" required defaultValue="" className={selectClass}>
        <option value="" disabled>選択してください</option>
        <option value="daily">ほぼ毎日</option>
        <option value="weekly">週に数回</option>
        <option value="occasionally">ときどき</option>
        <option value="rarely">ほとんど飲まない</option>
      </select>
    </label>
    <label className="block">コーヒー豆を焙煎したことはありますか
      <select name="roastedBefore" required defaultValue="" className={selectClass}>
        <option value="" disabled>選択してください</option>
        <option value="yes">ある</option><option value="no">ない</option>
      </select>
    </label>
    <fieldset className="space-y-4 border-t border-usuzumi pt-4">
      <legend className="pr-3 font-serif text-lg text-konsumi">焙煎の好み診断</legend>
      {preparationQuestions.map(({ field, label, options }) => <label key={field} className="block">{label}
        <select name={field} required defaultValue="" className={selectClass}>
          <option value="" disabled>選択してください</option>
          {Object.entries(options).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>)}
    </fieldset>
    <label className="block">当日聞きたいこと（任意）
      <textarea name="note" maxLength={400} rows={4} className={selectClass} />
    </label>
    <label className="flex items-start gap-3">
      <input type="checkbox" name="newsletter" value="yes" className="mt-1" />
      <span>三十日珈琲からのお知らせをメールで受け取る（任意）</span>
    </label>
    {state === "error" && <p role="alert">回答を保存できませんでした。もう一度お試しください。</p>}
    <button type="submit" disabled={state === "busy"} className="w-full rounded-sm bg-gold px-4 py-3 text-sumi disabled:opacity-60">
      {state === "busy" ? "送信中…" : "回答を送る"}
    </button>
  </form>;
}
