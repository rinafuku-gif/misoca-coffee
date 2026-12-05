"use client";
import { useEffect, useState } from "react";

let checking: Promise<boolean> | undefined;
function checkLaunch() {
  return checking ??= import("@line/liff").then(async ({ default:liff }) => {
    await liff.init({ liffId:"2013008894-eY4RKeNu" });
    return liff.isInClient() && liff.isLoggedIn();
  });
}
export function GiftLineClaim() {
  const [message,setMessage]=useState("LINEの起動を確認しています…");
  useEffect(() => {
    let active=true;
    void checkLaunch().then(ok => {
      if (active) setMessage(ok ? "LINEアプリ内で起動できました。" : "LINEアプリ内で確認用リンクを開いてください。");
    }).catch(() => { if (active) setMessage("LINEの起動を確認できませんでした。"); });
    return () => { active=false; };
  }, []);
  return <div><p role="status">{message}</p><p>これは起動確認用のページです。</p></div>;
}
