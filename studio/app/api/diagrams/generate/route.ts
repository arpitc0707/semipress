import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { generateDiagram } from "@/lib/make-diagram";
import { toErrorResponse } from "@/lib/http";
import { readDiagramRequest } from "../request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Runs Claude Code once. Closing the dialog (Cancel) aborts the request,
// which stops the claude process.
export async function POST(request: Request) {
  try {
    const req = readDiagramRequest(await request.json());
    const { prompt: _prompt, ...answer } = await generateDiagram(getContentDir(), req, { signal: request.signal });
    return NextResponse.json(answer);
  } catch (err) {
    return toErrorResponse(err);
  }
}
