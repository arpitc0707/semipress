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
  updated_at: string; // set by each publish that changed the post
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
      "id, slug, title, subtitle, level, description, summary, series_id, series_order, published_at, updated_at, created_at, body_html, series:series_id(slug, title)",
    )
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  return data as PostRow | null;
});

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
