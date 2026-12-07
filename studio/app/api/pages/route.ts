import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { createPage, listPages, type NewPage } from "@/lib/pages";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ pages: await listPages(getContentDir()) });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as NewPage;
    return NextResponse.json(await createPage(getContentDir(), input), { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
