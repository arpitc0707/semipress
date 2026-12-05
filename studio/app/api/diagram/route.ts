import { getContentDir } from "@/lib/config";
import { renderDiagramPreview } from "@/lib/diagrams";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const src = new URL(request.url).searchParams.get("src") ?? "";
    const png = await renderDiagramPreview(getContentDir(), src);
    return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "no-store" } });
  } catch (err) {
    return toErrorResponse(err);
  }
}
