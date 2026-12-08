import type { MetadataRoute } from "next";

// Crawlers that collect training data for AI models. Search crawlers
// (Googlebot, Bingbot and the rest) stay allowed; Google-Extended only
// controls whether Google may use pages for AI training, not search.
export const TRAINING_CRAWLERS = ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot"];

export function buildRobots(base: string): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/" },
      { userAgent: TRAINING_CRAWLERS, disallow: "/" },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}

export type SitemapSource = {
  posts: Array<{ slug: string; updatedAt: string }>;
  pages: Array<{ slug: string; updatedAt: string }>;
  series: Array<{ slug: string; updatedAt: string }>;
};

// Every address a reader can land on: home, published posts, pages and
// series, each with when it last changed.
export function buildSitemap(base: string, source: SitemapSource): MetadataRoute.Sitemap {
  const entry = (path: string, updatedAt?: string) => ({
    url: `${base}${path}`,
    ...(updatedAt ? { lastModified: new Date(updatedAt) } : {}),
  });
  const newest = [...source.posts, ...source.pages, ...source.series]
    .map((item) => item.updatedAt)
    .sort()
    .at(-1);
  return [
    entry("/", newest),
    ...source.posts.map((post) => entry(`/p/${post.slug}`, post.updatedAt)),
    ...source.series.map((series) => entry(`/series/${series.slug}`, series.updatedAt)),
    ...source.pages.map((page) => entry(`/${page.slug}`, page.updatedAt)),
  ];
}

// The site's public address: site.yml's site_url, else the address this
// request came in on (fine locally and on a preview deploy).
export function siteBase(siteUrl: string | null, headers: { get(name: string): string | null }): string {
  if (siteUrl) return siteUrl.replace(/\/+$/, "");
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  const proto = headers.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  return `${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}`;
}
