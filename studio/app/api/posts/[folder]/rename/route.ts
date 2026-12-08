import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { renamePostFolder } from "@/lib/rename";
import { toErrorResponse } from "@/lib/http";
import { StudioError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Renames a post's folder to match its slug (the editor's "Rename folder").
export async function POST(request: Request, { params }: { params: Promise<{ folder: string }> }) {
  try {
    const { folder } = await params;
    const input = (await request.json().catch(() => ({}))) as { to?: unknown };
    if (typeof input.to !== "string") throw new StudioError("Expected the new folder name", 400);
    return NextResponse.json(await renamePostFolder(getContentDir(), folder, input.to));
  } catch (err) {
    return toErrorResponse(err);
  }
}
