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
import { ConfigError, ValidationError } from "./errors.js";
import { repoRoot } from "./extensions/paths.js";
import { migrationSources, refName } from "./migrate/files.js";
import { checkMigrations } from "./migrate/run.js";
import { getSql } from "./db.js";
import { findOrphans, type ContentKind } from "./sync/identity.js";
import type { RegisteredExtension } from "@semipress/extension-api";
import { extensions as installedExtensions } from "./extensions.generated.js";
import { buildDirectiveRuntime } from "./extensions/directives.js";
import { resolveEnabled, type EnabledExtension } from "./extensions/runtime.js";
import { runExtensionSync, syncExtensionSettings } from "./extensions/sync.js";

export type PublishKind = "series" | "site" | "extension" | "post" | "page";
// previousSlug: set when a post's slug changed; its old address redirects.
export type PublishItem = { slug: string; action: SyncAction; sources: string[]; previousSlug?: string };
export type PublishWarning = { message: string; source?: string };
export type PublishSummary = { synced: number; unchanged: number; wouldSync: number; removed: number; wouldRemove: number };
export type PublishResult = {
  series: PublishItem[];
  site: PublishItem[];
  extensions: PublishItem[];
  posts: PublishItem[];
  pages: PublishItem[];
  warnings: PublishWarning[];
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
// watermark feeds every diagram), then extensions (posts may use their
// directives), then posts, then pages. site.yml's extensions entries are
// validated before anything syncs.
export async function publishContent(
  contentDir: string,
  opts: { dryRun: boolean; onItem?: (kind: PublishKind, item: PublishItem) => void; installed?: RegisteredExtension[] },
): Promise<PublishResult> {
  const { dryRun, onItem } = opts;
  const installed = opts.installed ?? installedExtensions;
  const rel = (file: string) => path.relative(contentDir, file);
  const { posts, pages, series, siteYml } = await walkContent(contentDir);
  const result: PublishResult = { series: [], site: [], extensions: [], posts: [], pages: [], warnings: [], summary: summarize([]) };
  const warn = (message: string, source?: string) => result.warnings.push(source ? { message, source } : { message });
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

  const siteData = siteYml ? await named(async () => parseSiteYml(await fs.readFile(siteYml, "utf8"), siteYml)) : null;
  const enabled: EnabledExtension[] = siteData ? await named(async () => resolveEnabled(siteData, siteYml!, installed)) : [];
  const directives = buildDirectiveRuntime(enabled, installed, siteData?.site_url ?? null);

  // The database must be at the schema this version expects (see `semi migrate`).
  // A tracked database that is behind stops here with a clear message, and a
  // database that was never set up says so; one that isn't tracked yet (set up
  // by hand) only gets a hint. With no database configured the check is skipped:
  // the first step that needs one fails with the usual message, and content
  // validation errors still come first.
  let checkSql: ReturnType<typeof getSql> | null = null;
  try {
    checkSql = getSql();
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
  }
  if (checkSql) {
    const gate = await checkMigrations(
      checkSql,
      await migrationSources(repoRoot(), installed.map((e) => ({ id: e.id, package: e.package })), { strict: false }),
    );
    if (gate.empty) {
      throw new ConfigError("This database has no Semipress tables yet. Run `npm run semi -- migrate` to set it up, then publish again.");
    }
    if (gate.tracked && gate.pending.length) {
      const shown = gate.pending.slice(0, 5).map(refName).join(", ");
      const more = gate.pending.length > 5 ? `, and ${gate.pending.length - 5} more` : "";
      throw new ConfigError(
        `The database is behind this version of Semipress: ${gate.pending.length} migration${gate.pending.length === 1 ? "" : "s"} pending (${shown}${more}). Run \`npm run semi -- migrate\`, then publish again.`,
      );
    }
    if (!gate.tracked) {
      warn("This database isn't tracked by `semi migrate` yet. Run `npm run semi -- migrate --baseline` once so updates can be applied safely.");
    }
  }

  const matched = { post: new Set<string>(), page: new Set<string>(), series: new Set<string>() };
  const seriesSlugs = new Set<string>();
  const keep = (kind: keyof typeof matched, id: string | undefined) => id && matched[kind].add(id);
  const item = ({ id: _id, ...rest }: Omit<PublishItem, "sources"> & { id?: string; sources?: string[] }, sources: string[]): PublishItem => ({ ...rest, sources });

  for (const file of series) {
    const r = await named(() => syncSeries(file, contentDir, { dryRun }));
    keep("series", r.id);
    seriesSlugs.add(r.slug);
    report("series", result.series, item(r, [rel(file)]));
  }
  if (siteYml) {
    const r = await named(() => syncSite(siteYml, { dryRun }));
    report("site", result.site, { slug: r.slug, action: r.action, sources: await siteSources(siteYml, contentDir) });
  }
  const watermark = siteYml ? await getWatermark(siteYml) : null;
  // A Semipress with no extensions never touches extension_setting, so sites
  // keep publishing against a database that lacks that table (and validation
  // errors surface before any database connection is needed).
  if (enabled.length || installed.length) {
    const sql = getSql();
    for (const i of await syncExtensionSettings(sql, enabled, dryRun)) report("extension", result.extensions, i);
    for (const e of enabled) {
      for (const i of await named(() => runExtensionSync(sql, contentDir, e, dryRun, warn))) report("extension", result.extensions, i);
    }
  }
  for (const file of posts) {
    const r = await named(() => syncPost(file, contentDir, { dryRun, watermark, pendingSeries: seriesSlugs, directives, warn }));
    keep("post", r.id);
    report("post", result.posts, item(r, r.sources));
  }
  const total = posts.length + pages.length + series.length;
  await removeOrphans("post", total, contentDir, matched.post, dryRun, (i) => report("post", result.posts, i));
  for (const file of pages) {
    const r = await named(() => syncPage(file, contentDir, { dryRun, directives, warn }));
    keep("page", r.id);
    report("page", result.pages, item(r, [rel(file)]));
  }
  await removeOrphans("page", total, contentDir, matched.page, dryRun, (i) => report("page", result.pages, i));
  // Last: posts may have just moved off a series that is going away.
  await removeOrphans("series", total, contentDir, matched.series, dryRun, (i) => report("series", result.series, i));

  result.summary = summarize([...result.series, ...result.site, ...result.extensions, ...result.posts, ...result.pages]);
  return result;
}

// A row that no file matched has lost its file (deleted, or renamed by hand
// along with its slug), so it comes off the site: listed as would-remove in a
// dry run, deleted on publish. Its redirects go with it (on delete cascade);
// a post's diagrams stay. A series still used by a post can't go: publishing
// stops and names the posts.
async function removeOrphans(
  kind: ContentKind,
  contentFileCount: number,
  folder: string,
  matched: Set<string>,
  dryRun: boolean,
  report: (item: PublishItem) => void,
): Promise<void> {
  const sql = getSql();
  const orphans = await findOrphans(sql, kind, matched, contentFileCount, folder);
  for (const row of orphans) {
    if (kind === "series") {
      const users = await sql`select slug from post where series_id = ${row.id} order by slug`;
      if (users.length) {
        throw new ValidationError(
          `The series "${row.slug}" has no file any more, but these posts still belong to it on the site: ${users.map((u) => u.slug).join(", ")}. Move them to another series (or out of it) and publish again.`,
        );
      }
    }
    if (!dryRun) await sql`delete from ${sql(kind)} where id = ${row.id}`;
    report({ slug: row.slug, action: dryRun ? "would-remove" : "removed", sources: [] });
  }
}
