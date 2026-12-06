import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { readPost } from "@/lib/posts";
import { splitPost } from "@/lib/frontmatter-edit";
import { savePost } from "@/lib/save";
import { deletePost } from "@/lib/delete";
import { toErrorResponse } from "@/lib/http";
import { StudioError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ folder: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { folder } = await params;
    const { raw, hash } = await readPost(getContentDir(), folder);
    if (new URL(request.url).searchParams.get("hashOnly") === "1") return NextResponse.json({ hash });
    let parts;
    try {
      parts = splitPost(raw);
    } catch (err) {
      throw new StudioError((err as Error).message, 422);
    }
    return NextResponse.json({ raw, hash, data: parts.data, body: parts.body });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const { folder } = await params;
    const input = (await request.json()) as { baseRaw: string; changes: Record<string, unknown>; body: string; force?: boolean };
    return NextResponse.json(await savePost(getContentDir(), folder, input));
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { folder } = await params;
    const input = (await request.json().catch(() => ({}))) as { hash?: unknown };
    if (typeof input.hash !== "string") throw new StudioError("Expected the hash of the post as you opened it", 400);
    return NextResponse.json(await deletePost(getContentDir(), folder, input.hash));
  } catch (err) {
    return toErrorResponse(err);
  }
}
