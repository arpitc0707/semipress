import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { createPost, listPosts } from "@/lib/posts";
import { listSeries } from "@/lib/series";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [posts, series] = await Promise.all([listPosts(getContentDir()), listSeries(getContentDir()).catch(() => [])]);
    // The list shows a series by its title; the slug stays for links.
    const titles = new Map(series.map((s) => [s.slug, s.title]));
    return NextResponse.json({ posts: posts.map((p) => ({ ...p, seriesTitle: p.series ? (titles.get(p.series) ?? p.series) : null })) });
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
