import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { deletePage, readPage, savePage } from "@/lib/pages";
import { splitPost } from "@/lib/frontmatter-edit";
import { toErrorResponse } from "@/lib/http";
import { StudioError } from "@/lib/errors";
import type { MarkdownSaveInput } from "@/lib/save";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ name: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { name } = await params;
    const { raw, hash } = await readPage(getContentDir(), name);
    if (new URL(request.url).searchParams.get("hashOnly") === "1") return NextResponse.json({ hash });
    let parts;
    try {
      parts = splitPost(raw);
    } catch (err) {
      throw new StudioError(`${(err as Error).message}. Fix it in a text editor.`, 422);
    }
    return NextResponse.json({ raw, hash, data: parts.data, body: parts.body });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const { name } = await params;
    const input = (await request.json()) as MarkdownSaveInput;
    return NextResponse.json(await savePage(getContentDir(), name, input));
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { name } = await params;
    const input = (await request.json().catch(() => ({}))) as { hash?: unknown };
    if (typeof input.hash !== "string") throw new StudioError("Expected the hash of the page as you opened it", 400);
    return NextResponse.json(await deletePage(getContentDir(), name, input.hash));
  } catch (err) {
    return toErrorResponse(err);
  }
}
