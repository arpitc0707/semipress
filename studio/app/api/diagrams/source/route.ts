import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { readDiagramSource } from "@/lib/make-diagram";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// An existing diagram's format and content, for Refine diagram.
export async function GET(request: Request) {
  try {
    const src = new URL(request.url).searchParams.get("src") ?? "";
    return NextResponse.json(await readDiagramSource(getContentDir(), src));
  } catch (err) {
    return toErrorResponse(err);
  }
}
