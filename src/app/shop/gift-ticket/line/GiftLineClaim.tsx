"use client";
import { useEffect, useRef, useState } from "react";
import { purchaseUi } from "@/features/shop/components/purchase-ui";

const liffId = "2013008894-eY4RKeNu";

export function GiftLineClaim() {
  const pending = useRef(false);
  const challengeRef = useRef<string | null>(null);
  const sdk = useRef<ReturnType<typeof initialize> | null>(null);
  const [state, setState] = useState("LINEで確認すると、確定した予約の案内を受け取れます。");
  const [busy, setBusy] = useState(false);
  const [linked, setLinked] = useState(false);
  async function initialize() {
    const { default: liff } = await import("@line/liff");
    await liff.init({ liffId });
    return liff;
  }
  useEffect(() => {
    sdk.current ??= initialize();
    void sdk.current.catch(() => setState("LINEを開けませんでした。元の予約画面からご確認ください。"));
  }, []);
  async function connect() {
    if (pending.current || linked) return;
    pending.current = true;
    setBusy(true);
    try {
      const liff = await (sdk.current ??= initialize());
      const fragment = new URLSearchParams(location.hash.slice(1));
      const challenge = challengeRef.current ?? fragment.get("claim");
      if (!challenge || !/^[a-f0-9]{64}$/.test(challenge)) {
        setState("予約の確認画面からLINEを開き直してください。");
        return;
      }
      challengeRef.current = challenge;
      if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
      const credential = liff.getAccessToken();
      if (!liff.isInClient() || !liff.isLoggedIn() || !credential) {
        setState("LINEアプリで、予約の確認画面から開き直してください。");
        return;
      }
      const reply = await fetch("/api/ec/purchase/gift-line-claim", {
        method:"POST", headers:{"content-type":"application/json"}, credentials:"omit", cache:"no-store",
        redirect:"error", signal:AbortSignal.timeout(8500), body:JSON.stringify({challenge,credential}),
      });
      if (!reply.ok || (await reply.json()).linked !== true) {
        setState("LINEとの接続を確認できませんでした。公式アカウントの友だち追加と予約の状態を確認してください。");
        return;
      }
      challengeRef.current = null;
      setLinked(true);
      setState("予約をLINEにつなぎました。");
    } catch {
      setState("接続を確認できませんでした。元の予約画面から状態を確認してください。");
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }
  return <div className="space-y-4">
    <p role="status">{state}</p>
    {!linked && <button className={purchaseUi.primary} type="button" disabled={busy} onClick={() => void connect()}>
      {busy ? "確認しています…" : "LINEで確認する"}
    </button>}
  </div>;
}
