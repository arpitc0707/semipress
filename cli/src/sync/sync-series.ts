// cli/src/sync/sync-series.ts
import fs from "node:fs/promises";
import yaml from "js-yaml";
import { getSql } from "../db.js";
import { ValidationError } from "../errors.js";
import { assertValidSlug, type SyncAction } from "./shared.js";

type SeriesYml = { slug: string; title: string; blurb?: string };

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
  return series as SeriesYml;
}

export async function syncSeries(
  filePath: string,
  opts: { dryRun?: boolean } = {},
): Promise<{ action: SyncAction; slug: string }> {
  const raw = await fs.readFile(filePath, "utf8");
  const data = validateSeries(yaml.load(raw), filePath);
  const blurb = data.blurb ?? null;
  const sql = getSql();

  const [existing] = await sql`select title, blurb from series where slug = ${data.slug}`;
  if (existing && existing.title === data.title && existing.blurb === blurb) {
    return { action: "unchanged", slug: data.slug };
  }

  if (opts.dryRun) {
    return { action: "would-sync", slug: data.slug };
  }

  await sql`
    insert into series (slug, title, blurb)
    values (${data.slug}, ${data.title}, ${blurb})
    on conflict (slug) do update set
      title = excluded.title, blurb = excluded.blurb, updated_at = now()
  `;

  return { action: "synced", slug: data.slug };
}
