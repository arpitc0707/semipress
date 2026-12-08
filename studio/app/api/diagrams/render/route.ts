import { getContentDir } from "@/lib/config";
import { renderDraft } from "@/lib/make-diagram";
import { toErrorResponse } from "@/lib/http";
import { StudioError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Preview as published: an unsaved version through the real renderer.
export async function POST(request: Request) {
  try {
    const { format, content } = (await request.json()) as { format?: string; content?: unknown };
    if ((format !== "canvas" && format !== "erd") || typeof content !== "string") throw new StudioError("Expected format and content", 400);
    const png = await renderDraft(getContentDir(), format, content);
    return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "no-store" } });
  } catch (err) {
    return toErrorResponse(err);
  }
}
