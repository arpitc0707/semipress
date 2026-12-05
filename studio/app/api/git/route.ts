import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { getStatus } from "@/lib/git";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getStatus(getContentDir()));
  } catch (err) {
    return toErrorResponse(err);
  }
}
