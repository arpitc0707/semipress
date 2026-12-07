import { getContentDir } from "@/lib/config";
import { readAsset } from "@/lib/site-file";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Fonts and images from assets/, so the theme sample, the preview and the
// image pickers show the real files before anything is published. The
// sandbox policy stops scripts inside an SVG from running if it's opened
// directly.
export async function GET(request: Request) {
  try {
    const rel = new URL(request.url).searchParams.get("path") ?? "";
    const { bytes, type } = await readAsset(getContentDir(), rel);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": type,
        "cache-control": "no-store",
        "content-security-policy": "sandbox",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
