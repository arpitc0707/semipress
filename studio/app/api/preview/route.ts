import { NextResponse } from "next/server";
import { renderPreview } from "@/lib/preview";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { body } = (await request.json()) as { body: string };
    return NextResponse.json({ html: renderPreview(String(body ?? "")) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
