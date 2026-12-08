import { getSupabaseClient } from "./supabase";

type RedirectRow = {
  post: { slug: string; status: string } | null;
  page: { slug: string } | null;
  series: { slug: string } | null;
};

// Where an old address now lives, or null. semi publish records a post's,
// page's or series' old address in the redirect table when its slug changes;
// each row points at exactly one of them by id, so the answer is always the
// item's current address. Posts redirect only when published.
export async function getRedirect(oldPath: string): Promise<string | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("redirect")
    .select("post:post_id(slug, status), page:page_id(slug), series:series_id(slug)")
    .eq("old_path", oldPath)
    .maybeSingle();
  if (error) throw error;
  const row = data as RedirectRow | null;
  if (!row) return null;
  const target = row.post
    ? row.post.status === "published"
      ? `/p/${row.post.slug}`
      : null
    : row.page
      ? `/${row.page.slug}`
      : row.series
        ? `/series/${row.series.slug}`
        : null;
  return target && target !== oldPath ? target : null;
}
