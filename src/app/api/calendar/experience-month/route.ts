import { getExperienceMonth } from "@/features/reservation/experience-month-service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month");
  const kind = searchParams.get("kind");
  const headers = { "cache-control":"private, no-store" };
  if (!month || !/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(month) || (kind !== "private" && kind !== "group")) {
    return Response.json({error:"INVALID_MONTH"},{status:400,headers});
  }
  const [year,number] = month.split("-").map(Number);
  const now = new Date(Date.now()+9*3_600_000);
  const distance = (year-now.getUTCFullYear())*12 + number-now.getUTCMonth()-1;
  if (distance < 0 || distance > 6) return Response.json({error:"INVALID_MONTH"},{status:400,headers});
  try {
    const days = await getExperienceMonth(year,number,kind);
    // Restrict the public response to requestable times. The reasons remain in the admin view.
    return Response.json({days:days.map(({day,status,starts})=>({day,status,starts}))},{headers});
  } catch {
    return Response.json({error:"AVAILABILITY_UNAVAILABLE"},{status:503,headers});
  }
}
