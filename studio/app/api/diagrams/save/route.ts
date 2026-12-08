import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { saveDiagram } from "@/lib/make-diagram";
import { toErrorResponse } from "@/lib/http";
import { StudioError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as Record<string, unknown>;
    const format = input.format === "erd" ? "erd" : input.format === "canvas" ? "canvas" : null;
    if (!format || typeof input.content !== "string" || typeof input.topic !== "string" || typeof input.name !== "string") {
      throw new StudioError("Expected topic, name, format and content", 400);
    }
    const replace = typeof input.replace === "string" && input.replace ? input.replace : undefined;
    return NextResponse.json(await saveDiagram(getContentDir(), { topic: input.topic, name: input.name, format, content: input.content, replace }));
  } catch (err) {
    return toErrorResponse(err);
  }
}
