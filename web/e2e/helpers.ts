export type Fixture = {
  postSlug: string;
  postTitle: string;
  seriesSlug: string;
  seriesTitle: string;
  siteTitle: string;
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
  const settingsRes = await fetch(`${url}/rest/v1/site_setting?select=site_title&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!settingsRes.ok) throw new Error(`Site settings lookup failed: ${settingsRes.status}`);
  const [settings] = (await settingsRes.json()) as { site_title: string }[];
  if (!settings) throw new Error("These tests need a published site_setting row.");
  return { siteTitle: settings.site_title, postSlug: row.slug, postTitle: row.title, seriesSlug: row.series.slug, seriesTitle: row.series.title };
}

export function escapeRegExp(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

/**
 * An address the site doesn't have is a 404, unless the publication sets
 * previous_site_url in site.yml: then it's a temporary redirect to the same
 * address on that site. Accepts either; returns which one happened.
 */
export async function expectNotFoundOrForwarded(
  request: import("@playwright/test").APIRequestContext,
  path: string,
): Promise<"not-found" | "forwarded"> {
  const { expect } = await import("@playwright/test");
  const res = await request.get(path, { maxRedirects: 0 });
  if (res.status() === 404) return "not-found";
  expect(res.status(), path).toBe(307);
  expect(res.headers().location ?? "", path).toMatch(new RegExp(`^https?://[^/]+${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
  expect(new URL(res.headers().location!).host, path).not.toBe(new URL(res.url()).host);
  return "forwarded";
}
