import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { listFontFiles, listImageFiles, readSite, saveSite } from "@/lib/site-file";
import { toErrorResponse } from "@/lib/http";
import { StudioError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const contentDir = getContentDir();
    const site = await readSite(contentDir);
    if (new URL(request.url).searchParams.get("hashOnly") === "1") return NextResponse.json({ hash: site.hash });
    const [fontFiles, imageFiles] = await Promise.all([listFontFiles(contentDir), listImageFiles(contentDir)]);
    return NextResponse.json({ ...site, fontFiles, imageFiles });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(request: Request) {
  try {
    const input = (await request.json()) as { baseRaw?: unknown; changes?: unknown; force?: boolean };
    if (typeof input.baseRaw !== "string" || !input.changes || typeof input.changes !== "object" || Array.isArray(input.changes)) {
      throw new StudioError("Expected baseRaw and changes", 400);
    }
    return NextResponse.json(
      await saveSite(getContentDir(), { baseRaw: input.baseRaw, changes: input.changes as Record<string, unknown>, force: !!input.force }),
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
