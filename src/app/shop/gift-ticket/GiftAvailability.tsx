"use client";

import { useState } from "react";
import { z } from "zod";
import { chatUrl } from "@/app/line/guide";
import { giftSlotSchema } from "@/features/shop/gift-ticket-contract";

const availability = z.object({ slots: z.array(giftSlotSchema).max(30) });

export function GiftAvailability({ experience }: { experience?: "group" } = {}) {
  const [slots, setSlots] = useState<z.infer<typeof giftSlotSchema>[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function load() {
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch(experience === "group" ? "/api/calendar/gift-slots?experience=group" : "/api/calendar/gift-slots", { signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error("GIFT_CALENDAR_UNAVAILABLE");
      setSlots(availability.parse(await response.json()).slots);
    } catch {
      setSlots(null);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return <div className="mb-5 border-y border-usuzumi py-4 text-sm text-haicha">
    <button type="button" onClick={() => void load()} disabled={loading}
      className="min-h-11 text-karekusa underline underline-offset-4 disabled:opacity-60">
      {loading ? "空き枠を確認中…" : experience === "group" ? "グループの空き日時を確認する" : "予約できる日時を確認する"}
    </button>
    <div aria-live="polite">
      {failed && <p>空き枠を取得できませんでした。公式 LINE かメールでお問い合わせください。</p>}
      {slots?.length === 0 && <p>予約できる日時は順次公開します。ご希望は<a href={chatUrl} className="text-karekusa underline underline-offset-4">公式 LINE</a> でご相談ください。</p>}
      {!!slots?.length && <>
        <p className="mb-2">空き枠（日本時間）。予約は受け取ったチケットのリンクからお申し込みください。</p>
        <ul className="space-y-1">
          {slots.map(({ day, start }) => <li key={day + start}>{day.replaceAll("-", "/")} {start}</li>)}
        </ul>
      </>}
    </div>
  </div>;
}
