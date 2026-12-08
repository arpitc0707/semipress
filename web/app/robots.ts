import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getSiteSettings } from "@/lib/site";
import { buildRobots, siteBase } from "@/lib/seo";

export default async function robots(): Promise<MetadataRoute.Robots> {
  // Read the request first, so this is built per request, never at build time.
  const requestHeaders = await headers();
  // The rules don't depend on the database; only the sitemap address does.
  const settings = await getSiteSettings().catch(() => null);
  return buildRobots(siteBase(settings?.siteUrl ?? null, requestHeaders));
}
