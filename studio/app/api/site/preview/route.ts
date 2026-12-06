import { NextResponse } from "next/server";
import type { Theme } from "@semipress/cli/lib";
import { getContentDir } from "@/lib/config";
import { previewTheme, readSite } from "@/lib/site-file";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The theme CSS for the Studio's sample and post preview. With no theme in the
// body, it uses the theme saved in site.yml.
export async function POST(request: Request) {
  try {
    const contentDir = getContentDir();
    const input = (await request.json().catch(() => ({}))) as { theme?: Theme };
    const theme = input.theme ?? (await readSite(contentDir)).theme;
    return NextResponse.json(await previewTheme(contentDir, theme));
  } catch (err) {
    return toErrorResponse(err);
  }
}
