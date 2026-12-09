import { getSupabaseClient } from "./supabase";
import type { FeedPost } from "./feed";

export const FEED_LIMIT = 20;

export async function getFeedPosts(): Promise<FeedPost[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("post")
    .select("slug, title, subtitle, description, summary, published_at, body_html")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(FEED_LIMIT);
  if (error) throw error;
  type Row = { slug: string; title: string; subtitle: string | null; description: string | null; summary: string | null; published_at: string | null; body_html: string };
  return ((data ?? []) as Row[]).map((row) => ({
    slug: row.slug,
    title: row.title,
    description: row.description ?? row.subtitle ?? row.summary,
    publishedAt: row.published_at,
    bodyHtml: row.body_html,
  }));
}
