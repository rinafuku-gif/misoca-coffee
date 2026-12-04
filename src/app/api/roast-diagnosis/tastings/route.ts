import { liveTasteResponse, roastMeasurementHeader, roastMeasurementVersion, roastMeasurementWithSecondCrack, roastingTastingsPath, tastingQuery } from "@/features/roast-diagnosis/live-tastings";

const origin = "https://misoca-management.misocacoffee.workers.dev";
const headers = { "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff", "X-Robots-Tag":"noindex" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const selection=tastingQuery.safeParse(Object.fromEntries(params));
  if (!selection.success || params.size!==Object.keys(selection.data).length) return new Response(null,{status:400,headers});
  try {
    const query=new URLSearchParams(selection.data);
    const measurementVersion=request.headers.get(roastMeasurementHeader);
    const includesSecondCrack=measurementVersion===roastMeasurementVersion || measurementVersion===roastMeasurementWithSecondCrack;
    const response=await fetch(origin+roastingTastingsPath+"?"+query,{
      redirect:"error",cache:"no-store",signal:AbortSignal.timeout(2000),
      ...(includesSecondCrack ? {headers:{[roastMeasurementHeader]:measurementVersion}} : {}),
    });
    if (!response.ok) return new Response(null,{status:503,headers});
    const data=liveTasteResponse.parse(await response.json());
    if (selection.data.drink!=="unknown" && data.items.some(item=>item.drink!==selection.data.drink)) return new Response(null,{status:503,headers});
    if (!includesSecondCrack) {
      for (const item of data.items) delete item.profile.secondCrack;
    }
    return Response.json(data,{headers});
  } catch {return new Response(null,{status:503,headers});}
}
