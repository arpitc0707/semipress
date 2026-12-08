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
import { getSql } from "./db.js";

export type PublishKind = "series" | "site" | "post" | "page";
// previousSlug: set when a post's slug changed; its old address redirects.
export type PublishItem = { slug: string; action: SyncAction; sources: string[]; previousSlug?: string };
export type PublishSummary = { synced: number; unchanged: number; wouldSync: number; removed: number; wouldRemove: number };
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
    removed: items.filter((i) => i.action === "removed").length,
    wouldRemove: items.filter((i) => i.action === "would-remove").length,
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
  const result: PublishResult = { series: [], site: [], posts: [], pages: [], summary: summarize([]) };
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
  const matchedPostIds = new Set<string>();
  for (const file of posts) {
    const { id, ...r } = await named(() => syncPost(file, contentDir, { dryRun, watermark }));
    if (id) matchedPostIds.add(id);
    report("post", result.posts, r);
  }
  await removeOrphanedPosts(contentDir, posts.length, matchedPostIds, dryRun, (item) => report("post", result.posts, item));
  for (const file of pages) {
    const r = await named(() => syncPage(file, { dryRun }));
    report("page", result.pages, { slug: r.slug, action: r.action, sources: [rel(file)] });
  }

  result.summary = summarize([...result.series, ...result.site, ...result.posts, ...result.pages]);
  return result;
}

// A post row that no file matched has lost its file (deleted, or renamed by
// hand along with its slug), so it comes off the site: listed as
// would-remove in a dry run, deleted on publish. Its diagram links and slug
// redirects go with it (on delete cascade); the diagrams themselves stay.
async function removeOrphanedPosts(
  contentDir: string,
  postFileCount: number,
  matched: Set<string>,
  dryRun: boolean,
  report: (item: PublishItem) => void,
): Promise<void> {
  const sql = getSql();
  const rows = await sql`select id, slug from post order by slug`;
  const orphans = rows.filter((r) => !matched.has(String(r.id)));
  if (!orphans.length) return;
  // No post files at all most likely means the wrong folder, not that every
  // post should disappear from the site.
  if (postFileCount === 0) {
    throw new ValidationError(
      `No post files found in ${path.join(contentDir, "posts")}, but the site has ${orphans.length} post(s). Publishing stopped rather than removing them all; check the content folder.`,
    );
  }
  for (const row of orphans) {
    if (!dryRun) await sql`delete from post where id = ${row.id}`;
    report({ slug: String(row.slug), action: dryRun ? "would-remove" : "removed", sources: [] });
  }
}
