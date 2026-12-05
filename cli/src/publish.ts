// cli/src/publish.ts
// The one publish path. `semi publish` and the Studio both call
// publishContent, so they can never behave differently.
import fs from "node:fs/promises";
import path from "node:path";
import { walkContent } from "./walk-content.js";
import { syncPost } from "./sync/sync-post.js";
import { syncPage } from "./sync/sync-page.js";
import { syncSeries } from "./sync/sync-series.js";
import { syncSite, getWatermark, parseSiteYml } from "./sync/sync-site.js";
import type { SyncAction } from "./sync/shared.js";
import { ValidationError } from "./errors.js";

export type PublishKind = "series" | "site" | "post" | "page";
export type PublishItem = { slug: string; action: SyncAction; sources: string[] };
export type PublishSummary = { synced: number; unchanged: number; wouldSync: number };
export type PublishResult = {
  series: PublishItem[];
  site: PublishItem[];
  posts: PublishItem[];
  pages: PublishItem[];
  summary: PublishSummary;
};

export function summarize(items: PublishItem[]): PublishSummary {
  return {
    synced: items.filter((i) => i.action === "synced").length,
    unchanged: items.filter((i) => i.action === "unchanged").length,
    wouldSync: items.filter((i) => i.action === "would-sync").length,
  };
}

async function siteSources(siteYml: string, contentDir: string): Promise<string[]> {
  const data = parseSiteYml(await fs.readFile(siteYml, "utf8"), siteYml);
  const images = Object.values(data.images ?? {}).filter((p): p is string => typeof p === "string");
  return [path.relative(contentDir, siteYml), ...images];
}

// Order matters: series first (posts reference them), then site.yml (its
// watermark feeds every diagram), then posts, then pages.
export async function publishContent(
  contentDir: string,
  opts: { dryRun: boolean; onItem?: (kind: PublishKind, item: PublishItem) => void },
): Promise<PublishResult> {
  const { dryRun, onItem } = opts;
  const rel = (file: string) => path.relative(contentDir, file);
  const { posts, pages, series, siteYml } = await walkContent(contentDir);
  const result: PublishResult = { series: [], site: [], posts: [], pages: [], summary: { synced: 0, unchanged: 0, wouldSync: 0 } };
  // Validation messages name the file they came from; show it relative to the
  // content folder (posts/hello/post.md) rather than as an absolute path.
  const named = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof ValidationError) {
        throw new ValidationError(err.message.split(contentDir + path.sep).join(""));
      }
      throw err;
    }
  };
  const report = (kind: PublishKind, list: PublishItem[], item: PublishItem) => {
    list.push(item);
    onItem?.(kind, item);
  };

  for (const file of series) {
    const r = await named(() => syncSeries(file, { dryRun }));
    report("series", result.series, { slug: String(r.slug), action: r.action, sources: [rel(file)] });
  }
  if (siteYml) {
    const r = await named(() => syncSite(siteYml, { dryRun }));
    report("site", result.site, { slug: r.slug, action: r.action, sources: await siteSources(siteYml, contentDir) });
  }
  const watermark = siteYml ? await getWatermark(siteYml) : null;
  for (const file of posts) {
    const r = await named(() => syncPost(file, contentDir, { dryRun, watermark }));
    report("post", result.posts, r);
  }
  for (const file of pages) {
    const r = await named(() => syncPage(file, { dryRun }));
    report("page", result.pages, { slug: r.slug, action: r.action, sources: [rel(file)] });
  }

  result.summary = summarize([...result.series, ...result.site, ...result.posts, ...result.pages]);
  return result;
}
