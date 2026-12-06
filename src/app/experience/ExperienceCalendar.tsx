"use client";

import { useEffect,useState } from "react";
import { ExperienceAvailabilityMonth } from "@/features/reservation/components/ExperienceAvailabilityMonth";

type Day = Parameters<typeof ExperienceAvailabilityMonth>[0]["days"][number];
const tokyoMonth = () => new Date(Date.now()+9*3_600_000).toISOString().slice(0,7);

export function ExperienceCalendar() {
  const [current,setCurrent]=useState(() => tokyoMonth());
  const [month,setMonth]=useState(current);
  const [kind,setKind]=useState<"private"|"group">("private");
  const [days,setDays]=useState<readonly Day[]>();
  const [error,setError]=useState(false);
  const [selection,setSelection]=useState<{day:string;start:string;kind:"immediate"|"request"}[]>([]);
  useEffect(()=>{
    setCurrent(tokyoMonth());
    function selectGroup() {
      if (location.hash === "#group-availability") {
        setKind("group");
        setSelection([]);
      }
    }
    selectGroup();
    window.addEventListener("hashchange",selectGroup);
    return ()=>window.removeEventListener("hashchange",selectGroup);
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    setDays(undefined);
    setError(false);
    void fetch(`/api/calendar/experience-month?${new URLSearchParams({month,kind})}`,{signal:controller.signal})
      .then(async response=>{
        if(!response.ok) throw Error("AVAILABILITY_UNAVAILABLE");
        const {days}=await response.json() as {days:Day[]};
        if(!controller.signal.aborted) setDays(days);
      })
      .catch(()=>{if(!controller.signal.aborted) setError(true);});
    return ()=>controller.abort();
  },[month,kind]);

  function move(delta:-1|1){
    const [year,number]=month.split("-").map(Number);
    const [startYear,startMonth]=current.split("-").map(Number);
    const max=new Date(Date.UTC(startYear,startMonth+5,1)).toISOString().slice(0,7);
    const next=new Date(Date.UTC(year,number-1+delta,1)).toISOString().slice(0,7);
    if(next>=current && next<=max) setMonth(next);
  }
  function choose(day:string,start:string,method:"immediate"|"request"){
    const candidate={day,start,kind:method};
    const next=method==="immediate" ? [candidate]
      : [...selection.filter(item=>item.kind==="request" && item.day!==day),candidate].slice(-3);
    setSelection(next);
    sessionStorage.setItem("misoca-experience-dates",JSON.stringify({kind,dates:next}));
  }

  return <section id="group-availability" className="mx-auto max-w-2xl scroll-mt-28 space-y-4">
    <h3 className="font-serif text-lg text-konsumi">焙煎体験の空き状況</h3>
    <label className="block">体験の種類 <select value={kind} className="min-h-11 border border-usuzumi px-3"
      onChange={event=>{
        const choice=event.target.value==="group"?"group":"private";
        setKind(choice);
        if (choice==="private" && location.hash==="#group-availability") {
          history.replaceState(history.state,"","#experience-availability");
        }
        setSelection([]);
        sessionStorage.removeItem("misoca-experience-dates");
      }}>
      <option value="private">プライベート</option>
      <option value="group">グループ焙煎レッスン</option>
    </select></label>
    {error ? <p role="status">空き状況を確認できませんでした。時間をおいて開き直してください。</p>
      : days ? <ExperienceAvailabilityMonth month={month} days={days} onMonthChange={move} onChoose={choose} />
        : <p role="status">空き状況を確認しています。</p>}
    {selection.length>0 && <div className="space-y-2" aria-live="polite">
      <p>{selection[0].kind==="immediate" ? "選択した日時" : "希望日時（異なる3日を選択）"}</p>
      <ul>{selection.map(item=><li key={item.day}>{item.day} {item.start}</li>)}</ul>
      <p>お持ちのチケットのリンクを開くと予約に進めます。チケットをお持ちでない方は先にご購入ください。</p>
      <a className="inline-flex min-h-11 items-center text-karekusa underline" href="#plans">チケットの購入へ</a>
    </div>}
  </section>;
}
