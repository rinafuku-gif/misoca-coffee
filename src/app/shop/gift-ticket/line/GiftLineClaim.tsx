"use client";
import { useEffect, useRef, useState } from "react";
import { GiftTicket } from "../use/GiftTicket";
import { chatUrl } from "@/app/line/guide";
import { readGiftLineInput } from "./gift-line-input";
import { purchaseUi } from "@/features/shop/components/purchase-ui";

const liffId = "2013008894-eY4RKeNu";

export function GiftLineClaim() {
  const pending = useRef(false);
  const inputRef = useRef<ReturnType<typeof readGiftLineInput>>(null);
  const sdk = useRef<ReturnType<typeof initialize> | null>(null);
  const [state, setState] = useState("LINEを確認しています…");
  const [inputStatus, setInputStatus] = useState<"checking" | "ready" | "missing" | "linked">("checking");
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null);
  async function initialize() {
    const { default: liff } = await import("@line/liff");
    await liff.init({ liffId });
    return liff;
  }
  useEffect(() => {
    sdk.current ??= initialize();
    let active = true;
    // LIFF processes its primary redirect state during init. Read only the
    // resulting fragment, after the SDK has completed navigation.
    void sdk.current.then(() => {
      if (!active) return;
      inputRef.current = readGiftLineInput(location.hash);
      setInputStatus(inputRef.current ? "ready" : "missing");
      setState(inputRef.current ? "LINEで確認すると、確定した予約の案内を受け取れます。" : "");
    }).catch(() => {
      if (!active) return;
      setInputStatus("missing");
      setState("LINEを開けませんでした。");
    });
    return () => { active = false; };
  }, []);
  async function connect() {
    const input = inputRef.current;
    if (!input || !sdk.current || pending.current || ticket) return;
    pending.current = true;
    setBusy(true);
    try {
      const liff = await sdk.current;
      if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
      const credential = liff.getAccessToken();
      const direct = "reservation" in input;
      const idToken = liff.getIDToken();
      if (!liff.isInClient() || !liff.isLoggedIn() || !credential || !idToken) {
        setState("LINEアプリで、予約の確認画面から開き直してください。");
        return;
      }
      const path = direct ? "/api/reservation/line" : "/api/ec/purchase/gift-line-claim";
      const body = direct ? {action:"claim",challenge:input.reservation,idToken,accessToken:credential} : {...input,credential,idToken};
      const reply = await fetch(path, {
        method:"POST", headers:{"content-type":"application/json"}, credentials:"omit", cache:"no-store",
        redirect:"error", signal:AbortSignal.timeout(8500), body:JSON.stringify(body),
      });
      const claim = reply.ok ? await reply.json() : null;
      if (claim?.linked !== true || (!direct && (typeof claim.ticket !== "string" || !/^[a-f0-9]{64}$/.test(claim.ticket)))) {
        setState("LINEとの接続を確認できませんでした。公式アカウントの友だち追加と予約の状態を確認してください。");
        return;
      }
      inputRef.current = null;
      if (direct) setInputStatus("linked");
      else setTicket(claim.ticket);
      setState("予約をLINEにつなぎました。");
    } catch {
      setState("接続を確認できませんでした。元の予約画面から状態を確認してください。");
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }
  return <div className="space-y-4">
    {state && <p role="status">{state}</p>}
    {ticket && <GiftTicket initialToken={ticket} />}
    {!ticket && inputStatus === "ready" && <button className={purchaseUi.primary} type="button" disabled={busy} onClick={() => void connect()}>
      {busy ? "確認しています…" : "LINEで確認する"}
    </button>}
    {inputStatus === "missing" && <>
      <p role="status">お手元のギフト券のメール（またはLINE）にあるリンクから開いてください。</p>
      <a className={purchaseUi.secondary} href={chatUrl}>公式LINEで相談する</a>
    </>}
  </div>;
}
