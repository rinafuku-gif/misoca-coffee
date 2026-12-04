import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import sharp from "sharp";
import { publicImageResponse } from "@/shared/notion/public-image";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ pageId: string }> }) {
  const { pageId } = await params;
  const query = new URL(request.url).searchParams;
  if (!query.has("line")) return publicImageResponse(request, pageId);

  const variant = query.get("line");
  const expected = query.get("v");
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };
  const missing = () => new Response(null, { status: 404, headers });
  if (!/^[a-f0-9]{32}$/.test(pageId) || (variant !== "original" && variant !== "preview") ||
      query.getAll("line").length !== 1 || query.getAll("v").length > 1 ||
      (expected !== null && !/^[a-f0-9]{64}$/.test(expected)) ||
      [...query.keys()].some(key => key !== "line" && key !== "v")) return missing();

  // Reuse the published product check, including its recheck after retrieval.
  const source = await publicImageResponse(request, pageId, "画像");
  if (!source.ok) return source;
  try {
    const original = Buffer.from(await source.arrayBuffer());
    const version = createHash("sha256").update(original).digest("hex");
    if (expected !== null && expected !== version) return missing();
    const preview = variant === "preview";
    const width = preview ? 640 : 1600;
    const data = await sharp(original, { limitInputPixels: 36_000_000 })
      .rotate().resize(width, width, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#f7f6f1" }).jpeg({ quality: preview ? 76 : 85 }).toBuffer();
    if (data.length > (preview ? 1_000_000 : 10_000_000)) return missing();
    return new Response(new Uint8Array(data), {
      status: 200, headers: { ...headers, "Content-Type": "image/jpeg",
        "Content-Length": String(data.length), "X-Misoca-Image-Version": version },
    });
  } catch { return missing(); }
}
