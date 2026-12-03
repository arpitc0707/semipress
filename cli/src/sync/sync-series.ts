// cli/src/sync/sync-series.ts
import fs from "node:fs/promises";
import yaml from "js-yaml";
import { getSql } from "../db.js";
import { ValidationError } from "../errors.js";
import { assertValidSlug, type SyncAction } from "./shared.js";

export async function syncSeries(
  filePath: string,
  opts: { dryRun?: boolean } = {},
): Promise<{ action: SyncAction; slug: string }> {
  const raw = await fs.readFile(filePath, "utf8");
  const data = yaml.load(raw) as { slug: string; title: string; blurb?: string };
  assertValidSlug(String(data?.slug ?? ""), filePath);
  if (typeof data.title !== "string" || !data.title) {
    throw new ValidationError(`Missing or invalid "title" in ${filePath}`);
  }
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
