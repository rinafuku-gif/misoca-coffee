"use client";

import { useState, type FormEvent } from "react";
import type { ExperienceDateRequest } from "../experience-date-request";

type Slot = ExperienceDateRequest["candidates"][number];
type Action = { kind: "choose" | "propose"; id: string; slot: Slot } | { kind: "cancel" | "decline"; id: string };
type Row = Pick<ExperienceDateRequest, "id" | "kind" | "guests" | "candidates" | "contact" | "channel" | "note" | "state" | "selected">;
const state = {
  requested: "受付済み", offered: "別日を打診中", confirming: "確定処理中", confirmed: "予約確定",
  canceling: "取消処理中", canceled: "取消済み", declined: "お断り済み",
};

export function ExperienceRequestDesk({ requests, act }: {
  requests: readonly Row[];
  act(action: Action): Promise<Row | null>;
}) {
  const [selected, setSelected] = useState<string>();
  const [updates, setUpdates] = useState<Record<string, Row>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = requests.map(row => updates[row.id] ?? row);
  const request = list.find(row => row.id === selected);
  const button = "min-h-11 rounded-sm border px-3 py-2 text-sm";

  async function action(next: Action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const updated = await act(next);
      if (!updated) throw Error("REQUEST_ACTION_UNCONFIRMED");
      setUpdates(previous => ({ ...previous, [updated.id]: updated }));
    } catch { setError("処理結果を確認できませんでした。状態を読み直してください。"); }
    finally { setBusy(false); }
  }

  function offer(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action({ kind: "propose", id, slot: { day: String(form.get("day") ?? ""), start: String(form.get("start") ?? "") } });
  }

  return <section className="space-y-4" aria-labelledby="experience-requests">
    <h2 id="experience-requests" className="text-xl font-medium">希望日のリクエスト</h2>
    {list.length ? <ul className="space-y-2">{list.map(row => <li key={row.id}>
      <button className={button} aria-pressed={selected === row.id} disabled={busy} type="button" onClick={() => { setSelected(row.id); setError(""); }}>
        {row.contact.realName} · {row.kind === "group" ? "グループ" : "プライベート"} · {row.guests}名 · {state[row.state]}
      </button>
    </li>)}</ul> : <p>リクエストはありません。</p>}
    {request && <article className="space-y-3 rounded-sm border p-4">
      <h3 className="font-medium">{request.contact.realName} · {state[request.state]}</h3>
      <p>{request.contact.email} · {request.channel === "line" ? "LINE" : "メール"}</p>
      {request.note && <p className="whitespace-pre-wrap">{request.note}</p>}
      {request.selected && <p>選択日時 {request.selected.day} {request.selected.start}</p>}
      <ul className="space-y-2">{request.candidates.map(slot => <li key={slot.day + slot.start} className="flex flex-wrap items-center gap-3">
        <span>{slot.day} {slot.start}</span>
        {request.state === "requested" && <button className={button} type="button" disabled={busy}
          onClick={() => void action({ kind: "choose", id: request.id, slot })}>この候補で確定</button>}
      </li>)}</ul>
      {["requested", "offered"].includes(request.state) && <>
        <form className="flex flex-wrap gap-3" onSubmit={event => offer(event, request.id)}>
          <label>別の日付 <input className="min-h-11 border px-2" required name="day" type="date" /></label>
          <label>開始時刻 <input className="min-h-11 border px-2" required name="start" type="time" /></label>
          <button className={button} disabled={busy} type="submit">この日時を打診</button>
        </form>
        <button className={button} type="button" disabled={busy}
          onClick={() => { if (window.confirm("このリクエストをお断りしますか？")) void action({ kind: "decline", id: request.id }); }}>お断りする</button>
      </>}
      {["confirmed", "canceling"].includes(request.state) && <button className={button} type="button" disabled={busy}
        onClick={() => { if (window.confirm("この予約を取り消しますか？")) void action({ kind: "cancel", id: request.id }); }}>予約を取り消す</button>}
      {error && <p role="alert">{error}</p>}
    </article>}
  </section>;
}
