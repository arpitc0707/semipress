import { NextResponse } from "next/server";
import { renderPreview } from "@/lib/preview";
import { getContentDir } from "@/lib/config";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { body } = (await request.json()) as { body: string };
    return NextResponse.json({ html: await renderPreview(String(body ?? ""), getContentDir()) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
