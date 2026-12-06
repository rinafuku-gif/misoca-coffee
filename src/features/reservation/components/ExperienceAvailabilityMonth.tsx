"use client";

import { useState } from "react";

type Day = {
  day: string;
  status: "immediate" | "request" | "closed";
  starts: readonly string[];
};

const marks = { immediate: "◎", request: "○", closed: "×" } as const;
const names = { immediate: "即時予約", request: "リクエスト", closed: "受付不可" } as const;

export function ExperienceAvailabilityMonth({ month, days, onMonthChange, onChoose }: {
  month: string;
  days: readonly Day[];
  onMonthChange: (delta: -1 | 1) => void;
  onChoose: (day: string, start: string, kind: "immediate" | "request") => void;
}) {
  const [selectedDay, setSelectedDay] = useState<string>();
  const first = new Date(month + "-01T00:00:00Z");
  const weekday = first.getUTCDay();
  const selected = days.find(day => day.day === selectedDay && day.status !== "closed");
  const monthText = `${first.getUTCFullYear()}年${first.getUTCMonth() + 1}月`;
  return <section aria-label="焙煎体験の予約カレンダー" className="mx-auto w-full max-w-2xl text-haicha">
    <div className="mb-5 flex items-center justify-between">
      <button type="button" aria-label="前の月" onClick={() => onMonthChange(-1)}
        className="h-11 w-11 rounded-full border border-karekusa/30">‹</button>
      <h3 className="font-serif text-lg text-konsumi">{monthText}</h3>
      <button type="button" aria-label="次の月" onClick={() => onMonthChange(1)}
        className="h-11 w-11 rounded-full border border-karekusa/30">›</button>
    </div>
    <p className="mb-5 text-center text-xs sm:text-sm">◎ 即時予約　○ リクエスト　× 受付不可</p>
    <div className="grid grid-cols-7 gap-1 text-center">
      {["日", "月", "火", "水", "木", "金", "土"].map(day => <span key={day} className="pb-2 text-xs">{day}</span>)}
      {Array.from({ length: weekday }, (_, index) => <span key={index} aria-hidden="true" />)}
      {days.map(day => <button key={day.day} type="button" disabled={day.status === "closed"}
        aria-label={`${day.day} ${names[day.status]}`} aria-pressed={selectedDay === day.day}
        className="min-h-12 rounded-sm border border-usuzumi/30 text-sm aria-pressed:border-gold aria-pressed:bg-gold/10 disabled:bg-tsuchikabe disabled:text-haicha/70"
        onClick={() => setSelectedDay(day.day)}>
        <span className="block">{Number(day.day.slice(-2))}</span>
        <span aria-hidden="true" className="block font-medium">{marks[day.status]}</span>
      </button>)}
    </div>
    {selected && selected.status !== "closed" && <div className="mt-5 border-t border-usuzumi/30 pt-4">
      <h4 className="mb-2">{selected.day.replaceAll("-", "/")}（日本時間）</h4>
      <div className="flex flex-wrap gap-2">
        {selected.starts.map(start => <button key={start} type="button"
          className="min-h-11 rounded-sm border border-karekusa/30 px-4"
          onClick={() => { if (selected.status !== "closed") onChoose(selected.day, start, selected.status); }}>
          {start}
        </button>)}
      </div>
    </div>}
  </section>;
}
