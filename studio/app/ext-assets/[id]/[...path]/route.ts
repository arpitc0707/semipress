import fs from "node:fs/promises";
import { getContentDir } from "@/lib/config";
import { panelFor } from "@/lib/extensions";
import { resolveInside } from "@/lib/extension-files";
import { assetHeaders } from "@/lib/panel-sandbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  try {
    const { id, path: parts } = await params;
    const panel = await panelFor(getContentDir(), id);
    const file = await resolveInside(panel.assetsDir, parts.join("/"));
    const body = await fs.readFile(file);
    return new Response(body, { headers: assetHeaders(file, panel.allow) });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
