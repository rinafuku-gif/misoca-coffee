"use client";

import { useEffect, useState } from "react";

export default function NewsletterUnsubscribePage() {
  const [token,setToken] = useState("");
  const [state,setState] = useState<"loading"|"ready"|"busy"|"done"|"invalid"|"error">("loading");

  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    setToken(value);
    setState(value ? "ready" : "invalid");
  },[]);

  async function unsubscribe() {
    setState("busy");
    try {
      const result = await fetch("/api/newsletter/unsubscribe",{method:"POST",body:token});
      if (result.status === 404 || result.status === 400) {setState("invalid");return;}
      if (result.status !== 204) {setState("error");return;}
      window.history.replaceState(null,"",window.location.pathname);
      setState("done");
    } catch {setState("error");}
  }

  return <main className="mx-auto max-w-xl px-5 py-24">
    <h1 className="font-serif text-2xl">お知らせメールの配信停止</h1>
    {state === "loading" && <p role="status">確認しています。</p>}
    {state === "done" && <p role="status">お知らせメールの配信を停止しました。</p>}
    {state === "invalid" && <p role="alert">メールに記載された配信停止リンクをご確認ください。</p>}
    {state === "error" && <p role="alert">配信停止を受け付けられませんでした。もう一度お試しください。</p>}
    {(state === "ready" || state === "busy" || state === "error") &&
      <button type="button" className="mt-6 rounded-sm bg-gold px-5 py-3" onClick={unsubscribe} disabled={state === "busy"}>
        配信を停止する
      </button>}
  </main>;
}
