import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { panelsFor } from "@/lib/extensions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ panels: await panelsFor(getContentDir()) });
}
