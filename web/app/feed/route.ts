import { headers } from "next/headers";
import { getSiteSettings } from "@/lib/site";
import { getFeedPosts } from "@/lib/feed-source";
import { buildFeed } from "@/lib/feed";
import { siteBase } from "@/lib/seo";

// The RSS feed: the latest published posts with their full text.
export async function GET(): Promise<Response> {
  // Read the request first, so this is built per request, never at build time.
  const requestHeaders = await headers();
  const [settings, posts] = await Promise.all([getSiteSettings(), getFeedPosts()]);
  const base = siteBase(settings?.siteUrl ?? null, requestHeaders);
  const xml = buildFeed(
    base,
    { siteTitle: settings?.siteTitle ?? "Feed", description: settings?.description ?? null, author: settings?.author ?? null },
    posts,
  );
  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      // Shared caches (Vercel's CDN) may keep it for five minutes, like the pages.
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
