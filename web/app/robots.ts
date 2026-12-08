import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getSiteSettings } from "@/lib/site";
import { buildRobots, siteBase } from "@/lib/seo";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const settings = await getSiteSettings();
  return buildRobots(siteBase(settings?.siteUrl ?? null, await headers()));
}
