import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { listTopics } from "@/lib/make-diagram";
import { isClaudeAvailable } from "@/lib/claude";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The diagrams/<topic>/ folders, and whether Claude Code is installed.
export async function GET() {
  try {
    const [topics, available] = await Promise.all([listTopics(getContentDir()), isClaudeAvailable()]);
    return NextResponse.json({ topics, available });
  } catch (err) {
    return toErrorResponse(err);
  }
}
