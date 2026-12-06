import { getContentDir } from "@/lib/config";
import { readFontAsset } from "@/lib/site-file";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Font files from assets/, so the theme sample and the preview use the real
// fonts before anything is published.
export async function GET(request: Request) {
  try {
    const rel = new URL(request.url).searchParams.get("path") ?? "";
    const { bytes, type } = await readFontAsset(getContentDir(), rel);
    return new Response(new Uint8Array(bytes), { headers: { "content-type": type, "cache-control": "no-store" } });
  } catch (err) {
    return toErrorResponse(err);
  }
}
