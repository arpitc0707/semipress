import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getSiteSettings } from "@/lib/site";
import { getSitemapSource } from "@/lib/sitemap-source";
import { buildSitemap, siteBase } from "@/lib/seo";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [settings, source] = await Promise.all([getSiteSettings(), getSitemapSource()]);
  return buildSitemap(siteBase(settings?.siteUrl ?? null, await headers()), source);
}
