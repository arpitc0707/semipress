import { NextResponse } from "next/server";
import type { Theme } from "@semipress/cli/lib";
import { getContentDir } from "@/lib/config";
import { listFontFiles, readSite, saveSiteTheme } from "@/lib/site-file";
import { toErrorResponse } from "@/lib/http";
import { StudioError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const contentDir = getContentDir();
    const site = await readSite(contentDir);
    if (new URL(request.url).searchParams.get("hashOnly") === "1") return NextResponse.json({ hash: site.hash });
    return NextResponse.json({ ...site, fontFiles: await listFontFiles(contentDir) });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(request: Request) {
  try {
    const input = (await request.json()) as { baseRaw?: unknown; theme?: unknown; force?: boolean };
    if (typeof input.baseRaw !== "string" || !input.theme || typeof input.theme !== "object") {
      throw new StudioError("Expected baseRaw and theme", 400);
    }
    return NextResponse.json(
      await saveSiteTheme(getContentDir(), { baseRaw: input.baseRaw, theme: input.theme as Theme, force: !!input.force }),
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
