import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { push } from "@/lib/git";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await push(getContentDir());
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
