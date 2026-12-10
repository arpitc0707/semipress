import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { panelFor } from "@/lib/extensions";
import { handlePanelOp } from "@/lib/panel-ops";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { op, args } = (await request.json()) as { op?: unknown; args?: unknown };
    const panel = await panelFor(getContentDir(), id);
    return NextResponse.json({ result: await handlePanelOp(panel, op, args) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
