import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { deleteSeriesFile, readSeriesFile, saveSeriesFile } from "@/lib/series-file";
import { toErrorResponse } from "@/lib/http";
import { StudioError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ name: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { name } = await params;
    const series = await readSeriesFile(getContentDir(), name);
    if (new URL(request.url).searchParams.get("hashOnly") === "1") return NextResponse.json({ hash: series.hash });
    return NextResponse.json(series);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const { name } = await params;
    const input = (await request.json()) as { baseRaw?: unknown; changes?: unknown; force?: boolean };
    if (typeof input.baseRaw !== "string" || !input.changes || typeof input.changes !== "object" || Array.isArray(input.changes)) {
      throw new StudioError("Expected baseRaw and changes", 400);
    }
    return NextResponse.json(
      await saveSeriesFile(getContentDir(), name, { baseRaw: input.baseRaw, changes: input.changes as Record<string, unknown>, force: !!input.force }),
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { name } = await params;
    const input = (await request.json().catch(() => ({}))) as { hash?: unknown };
    if (typeof input.hash !== "string") throw new StudioError("Expected the hash of the series as you opened it", 400);
    return NextResponse.json(await deleteSeriesFile(getContentDir(), name, input.hash));
  } catch (err) {
    return toErrorResponse(err);
  }
}
