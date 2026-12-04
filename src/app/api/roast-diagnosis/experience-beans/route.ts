import { readExperienceStockForRequest } from "@/features/roast-diagnosis/experience-stock-server";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };

export async function GET(request: Request) {
  try {
    return Response.json(await readExperienceStockForRequest(request), { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
