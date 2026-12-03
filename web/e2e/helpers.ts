export type Fixture = {
  postSlug: string;
  postTitle: string;
  seriesSlug: string;
  seriesTitle: string;
};

/**
 * The e2e tests run against whatever the connected publication has
 * published, so they look their fixtures up instead of hardcoding slugs.
 * Needs at least one published post that belongs to a series.
 */
export async function loadFixture(): Promise<Fixture> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required");
  const query =
    "post?select=slug,title,series!inner(slug,title)&status=eq.published&order=published_at.desc&limit=1";
  const res = await fetch(`${url}/rest/v1/${query}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`Fixture lookup failed: ${res.status}`);
  const [row] = (await res.json()) as { slug: string; title: string; series: { slug: string; title: string } }[];
  if (!row) throw new Error("These tests need at least one published post that belongs to a series.");
  return { postSlug: row.slug, postTitle: row.title, seriesSlug: row.series.slug, seriesTitle: row.series.title };
}

export function escapeRegExp(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}
