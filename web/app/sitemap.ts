import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getSiteSettings } from "@/lib/site";
import { getSitemapSource } from "@/lib/sitemap-source";
import { buildSitemap, siteBase } from "@/lib/seo";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Read the request first, so this is built per request, never at build time.
  const requestHeaders = await headers();
  const [settings, source] = await Promise.all([getSiteSettings(), getSitemapSource()]);
  return buildSitemap(siteBase(settings?.siteUrl ?? null, requestHeaders), source);
}
