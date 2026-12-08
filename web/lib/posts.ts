import { cache } from "react";
import { getSupabaseClient } from "./supabase";
import { POST_LIST_COLUMNS, toListPost, type ListPost, type PostListRow } from "./post-list";
import type { SeriesSiblingPost } from "./series";

export type PostRow = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  level: string | null;
  description: string | null;
  summary: string | null;
  series_id: string | null;
  series_order: number | null;
  published_at: string | null;
  created_at: string;
  body_html: string;
  series: { slug: string; title: string } | null;
};

export async function getPublishedSlugs(): Promise<string[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("post").select("slug").eq("status", "published");
  if (error) throw error;
  return ((data ?? []) as Array<{ slug: string }>).map((row) => row.slug);
}

export const getPostBySlug = cache(async (slug: string): Promise<PostRow | null> => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("post")
    .select(
      "id, slug, title, subtitle, level, description, summary, series_id, series_order, published_at, created_at, body_html, series:series_id(slug, title)",
    )
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  return data as PostRow | null;
});

// The current slug of the published post an old slug redirects to, or null.
// semi publish records a published post's old slug when its slug changes.
export async function getRedirectSlug(oldSlug: string): Promise<string | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("post_slug_redirect")
    .select("post:post_id(slug, status)")
    .eq("old_slug", oldSlug)
    .maybeSingle();
  if (error) throw error;
  const post = (data as { post: { slug: string; status: string } | null } | null)?.post;
  return post && post.status === "published" && post.slug !== oldSlug ? post.slug : null;
}

export async function getRecentPosts(limit: number): Promise<ListPost[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("post")
    .select(POST_LIST_COLUMNS)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as PostListRow[]).map(toListPost);
}

export async function getSeriesSiblings(seriesId: string): Promise<SeriesSiblingPost[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("post")
    .select("slug, title, series_order")
    .eq("series_id", seriesId)
    .eq("status", "published")
    .order("series_order", { ascending: true });
  if (error) throw error;
  return (
    (data ?? []) as Array<{ slug: string; title: string; series_order: number }>
  ).map((row) => ({
    slug: row.slug,
    title: row.title,
    seriesOrder: row.series_order,
  }));
}
