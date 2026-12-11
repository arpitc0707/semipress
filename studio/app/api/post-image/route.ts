import { getContentDir } from "@/lib/config";
import { readPostImage } from "@/lib/post-images";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// An image stored next to a post, so the preview shows it before publishing.
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const { bytes, type } = await readPostImage(getContentDir(), params.get("folder") ?? "", params.get("path") ?? "");
    return new Response(new Uint8Array(bytes), {
      headers: { "content-type": type, "cache-control": "no-store", "content-security-policy": "sandbox", "x-content-type-options": "nosniff" },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
