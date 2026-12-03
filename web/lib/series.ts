import { cache } from "react";
import { getSupabaseClient } from "./supabase";
import { POST_LIST_COLUMNS, toListPost, type ListPost, type PostListRow } from "./post-list";

export type SeriesSiblingPost = { slug: string; title: string; seriesOrder: number };

export function computePartLabel(order: number, total: number): string {
  return `Part ${order} of ${total}`;
}

export function computeAdjacent(
  siblings: SeriesSiblingPost[],
  currentSlug: string,
): { prev: SeriesSiblingPost | null; next: SeriesSiblingPost | null } {
  const index = siblings.findIndex((sibling) => sibling.slug === currentSlug);
  if (index === -1) {
    return { prev: null, next: null };
  }
  return {
    prev: index > 0 ? siblings[index - 1] : null,
    next: index < siblings.length - 1 ? siblings[index + 1] : null,
  };
}

export type SeriesMeta = { id: string; title: string; blurb: string | null };

export const getSeriesBySlug = cache(async (slug: string): Promise<SeriesMeta | null> => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("series")
    .select("id, title, blurb")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return data as SeriesMeta | null;
});

export type SeriesPost = ListPost & { seriesOrder: number };

export async function getSeriesPosts(seriesId: string): Promise<SeriesPost[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("post")
    .select(`${POST_LIST_COLUMNS}, series_order`)
    .eq("series_id", seriesId)
    .eq("status", "published")
    .order("series_order", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as Array<PostListRow & { series_order: number }>).map((row) => ({
    ...toListPost(row),
    seriesOrder: row.series_order,
  }));
}
