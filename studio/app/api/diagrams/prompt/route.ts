import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { diagramPrompt } from "@/lib/make-diagram";
import { toErrorResponse } from "@/lib/http";
import { readDiagramRequest } from "../request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The prompt and style brief, for Open in Claude Design. Runs nothing.
export async function POST(request: Request) {
  try {
    return NextResponse.json({ prompt: await diagramPrompt(getContentDir(), readDiagramRequest(await request.json())) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
