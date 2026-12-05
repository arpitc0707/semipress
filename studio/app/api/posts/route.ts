import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { createPost, listPosts } from "@/lib/posts";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ posts: await listPosts(getContentDir()) });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { title: string; slug: string };
    return NextResponse.json(await createPost(getContentDir(), input), { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
