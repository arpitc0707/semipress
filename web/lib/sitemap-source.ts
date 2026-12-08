import { getSupabaseClient } from "./supabase";
import type { SitemapSource } from "./seo";

export async function getSitemapSource(): Promise<SitemapSource> {
  const supabase = getSupabaseClient();
  const [posts, pages, series] = await Promise.all([
    supabase.from("post").select("slug, updated_at").eq("status", "published").order("published_at", { ascending: false }),
    supabase.from("page").select("slug, updated_at").order("slug"),
    supabase.from("series").select("slug, updated_at").order("slug"),
  ]);
  for (const result of [posts, pages, series]) if (result.error) throw result.error;
  const rows = (data: unknown) =>
    ((data ?? []) as Array<{ slug: string; updated_at: string }>).map((row) => ({ slug: row.slug, updatedAt: row.updated_at }));
  return { posts: rows(posts.data), pages: rows(pages.data), series: rows(series.data) };
}
