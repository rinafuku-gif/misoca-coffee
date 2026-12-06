import { afterEach,expect,it,vi } from "vitest";

const calendar=vi.hoisted(()=>vi.fn());
vi.mock("./experience-calendar-read",()=>({readExperienceCalendar:calendar}));

import { canAcceptExperienceTime,getExperienceMonth } from "./experience-month-service";

afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.useRealTimers();calendar.mockReset();});

it("projects one specific offering and checks latest staff overrides again at confirmation",async()=>{
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-06T12:00:00+09:00"));
  vi.stubEnv("MISOCA_PURCHASE_BACKEND_ORIGIN","https://example.invalid");
  vi.stubEnv("MISOCA_GIFT_CALENDAR_TOKEN","a".repeat(64));
  const at=(s:string)=>Date.parse("2026-12-13T"+s+":00+09:00");
  const group={kind:"group",start:at("10:00"),end:at("12:00")};
  calendar.mockResolvedValue({published:[group],calendarBusy:[group],occupied:[]});
  const fetchMock=vi.fn()
    .mockResolvedValueOnce(Response.json({overrides:[{day:"2026-12-13",weekday:null,mode:"allow",start:600,end:720}],claims:[]}))
    .mockResolvedValueOnce(Response.json({overrides:[{day:"2026-12-13",weekday:null,mode:"block",start:600,end:720}],claims:[]}));
  vi.stubGlobal("fetch",fetchMock);
  const days=await getExperienceMonth(2026,12,"group");
  expect(days.find(day=>day.day==="2026-12-13")).toMatchObject({status:"immediate",starts:["10:00"]});
  expect(await canAcceptExperienceTime("2026-12-13","10:00","group")).toBe(false);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
