// cli/src/sync/sync-series.ts
import fs from "node:fs/promises";
import path from "node:path";
import yaml from "js-yaml";
import { getSql } from "../db.js";
import { ValidationError } from "../errors.js";
import { assertValidSlug, type SyncAction } from "./shared.js";
import { findRow, readPreviousSlugs, writeRedirects } from "./identity.js";

type SeriesYml = { slug: string; title: string; blurb?: string; previous_slugs?: string[] };

// The checks a series file must pass to publish. Shared with the Studio,
// which runs them before saving.
export function validateSeries(data: unknown, filePath: string): SeriesYml {
  const series = (data && typeof data === "object" ? data : {}) as Partial<SeriesYml>;
  assertValidSlug(String(series.slug ?? ""), filePath);
  if (typeof series.title !== "string" || !series.title) {
    throw new ValidationError(`Missing or invalid "title" in ${filePath}`);
  }
  if (series.blurb !== undefined && series.blurb !== null && typeof series.blurb !== "string") {
    throw new ValidationError(`Invalid "blurb" (string) in ${filePath}`);
  }
  if (series.previous_slugs !== undefined && series.previous_slugs !== null && !Array.isArray(series.previous_slugs)) {
    throw new ValidationError(`previous_slugs in ${filePath} must be a list of slugs`);
  }
  return series as SeriesYml;
}

export async function syncSeries(
  filePath: string,
  contentDir: string,
  opts: { dryRun?: boolean } = {},
): Promise<{ action: SyncAction; slug: string; previousSlug?: string; id?: string }> {
  const raw = await fs.readFile(filePath, "utf8");
  const data = validateSeries(yaml.load(raw), filePath);
  const blurb = data.blurb ?? null;
  const previousSlugs = readPreviousSlugs(data.previous_slugs, data.slug, filePath);
  const sourcePath = path.relative(contentDir, filePath);
  const sql = getSql();

  // Found by file, then slug, then previous_slugs (see identity.ts).
  const existing = await findRow(sql, "series", { sourcePath, slug: data.slug, previousSlugs, filePath, columns: ["title", "blurb"] });
  const previousSlug = existing && existing.slug !== data.slug ? existing.slug : undefined;
  const moved = !!existing && existing.source_path !== sourcePath;
  const base = { slug: data.slug, ...(previousSlug ? { previousSlug } : {}), ...(existing ? { id: existing.id } : {}) };
  if (existing && existing.title === data.title && existing.blurb === blurb && !previousSlug && !moved) {
    // Redirects can still be new (previous_slugs edited by hand).
    if (!opts.dryRun && previousSlugs.length) await writeRedirects(sql, "series", existing.id, data.slug, previousSlugs);
    return { action: "unchanged", ...base };
  }

  if (opts.dryRun) {
    return { action: "would-sync", ...base };
  }

  let id = existing?.id ?? "";
  await sql.begin(async (tx) => {
    if (existing) {
      await tx`
        update series set slug = ${data.slug}, title = ${data.title}, blurb = ${blurb}, source_path = ${sourcePath}, updated_at = now()
        where id = ${existing.id}
      `;
    } else {
      const [row] = await tx`
        insert into series (slug, title, blurb, source_path) values (${data.slug}, ${data.title}, ${blurb}, ${sourcePath})
        returning id
      `;
      id = String(row.id);
    }
    const redirectFrom = [...previousSlugs, ...(previousSlug && !previousSlugs.includes(previousSlug) ? [previousSlug] : [])];
    await writeRedirects(tx, "series", id, data.slug, redirectFrom);
  });

  return { action: "synced", ...base, id };
}
