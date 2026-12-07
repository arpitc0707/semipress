import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { buildNewsletter } from "@/lib/newsletter";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ folder: string }> };

// The email version of a saved post: ?mode=full|teaser&diagram=<src>|none (full by default)
export async function GET(request: Request, { params }: Context) {
  try {
    const { folder } = await params;
    const query = new URL(request.url).searchParams;
    const mode = query.get("mode") === "teaser" ? "teaser" : "full";
    const diagramParam = query.get("diagram");
    const diagram = diagramParam === null ? undefined : diagramParam === "none" ? null : diagramParam;
    return NextResponse.json(await buildNewsletter(getContentDir(), folder, { mode, diagram }));
  } catch (err) {
    return toErrorResponse(err);
  }
}
