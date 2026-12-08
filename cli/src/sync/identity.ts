// cli/src/sync/identity.ts
// How publishing recognises a post, page or series it has seen before, records
// redirects from old addresses, and removes rows whose file is gone. Shared by
// the three sync modules so they follow one set of rules.
import type postgres from "postgres";
import { ValidationError } from "../errors.js";
import { assertValidSlug } from "./shared.js";

export type ContentKind = "post" | "page" | "series";

const TABLE: Record<ContentKind, string> = { post: "post", page: "page", series: "series" };
const FK: Record<ContentKind, string> = { post: "post_id", page: "page_id", series: "series_id" };

// The address a slug has on the site.
export function pathFor(kind: ContentKind, slug: string): string {
  return kind === "post" ? `/p/${slug}` : kind === "series" ? `/series/${slug}` : `/${slug}`;
}

// previous_slugs: a list of valid slugs other than the item's own.
export function readPreviousSlugs(value: unknown, slug: string, filePath: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ValidationError(`previous_slugs in ${filePath} must be a list of slugs`);
  const out: string[] = [];
  for (const item of value) {
    const old = String(item);
    assertValidSlug(old, filePath);
    if (old !== slug && !out.includes(old)) out.push(old);
  }
  return out;
}

type Sql = postgres.Sql | postgres.TransactionSql;
export type MatchedRow = { id: string; slug: string; source_path: string | null; [key: string]: unknown };

// Finds the row for a file: by its path, then its slug, then one of its
// previous slugs. So a changed slug, a moved file, or both (with the old slug
// in previous_slugs) all keep the same row and id.
export async function findRow(
  sql: Sql,
  kind: ContentKind,
  input: { sourcePath: string; slug: string; previousSlugs: string[]; filePath: string; columns: string[] },
): Promise<MatchedRow | undefined> {
  const table = sql(TABLE[kind]);
  const cols = sql(["id", "slug", "source_path", ...input.columns]);
  const [byPath] = await sql`select ${cols} from ${table} where source_path = ${input.sourcePath}`;
  const [bySlug] = byPath?.slug === input.slug ? [byPath] : await sql`select ${cols} from ${table} where slug = ${input.slug}`;
  if (byPath && bySlug && bySlug.id !== byPath.id) {
    throw new ValidationError(
      `The slug "${input.slug}" in ${input.filePath} is already used by another ${kind}${bySlug.source_path ? ` (${bySlug.source_path})` : ""}`,
    );
  }
  let row = (byPath ?? bySlug) as MatchedRow | undefined;
  if (!row && input.previousSlugs.length) {
    const byPrevious = await sql`select ${cols} from ${table} where slug = any(${input.previousSlugs})`;
    if (byPrevious.length > 1) {
      throw new ValidationError(`previous_slugs in ${input.filePath} match more than one ${kind} (${byPrevious.map((r) => r.slug).join(", ")})`);
    }
    row = byPrevious[0] as MatchedRow | undefined;
  }
  if (row) row.id = String(row.id);
  return row;
}

// Old addresses redirect to this item; its own address never redirects (a new
// item took an old address, or this one was renamed back). Redirects are only
// added; one goes when its address is used again or its item is deleted.
export async function writeRedirects(tx: Sql, kind: ContentKind, id: string, slug: string, oldSlugs: string[]): Promise<void> {
  await tx`delete from redirect where old_path = ${pathFor(kind, slug)}`;
  for (const old of oldSlugs) {
    await tx`
      insert into redirect (old_path, ${tx(FK[kind])}) values (${pathFor(kind, old)}, ${id})
      on conflict (old_path) do update set
        post_id = excluded.post_id, page_id = excluded.page_id, series_id = excluded.series_id
    `;
  }
}

// Rows no file matched in this publish. Refuses when the content folder has
// no posts, pages or series at all, which most likely means the wrong folder
// rather than that everything should come off the site.
export async function findOrphans(
  sql: Sql,
  kind: ContentKind,
  matched: Set<string>,
  contentFileCount: number,
  folder: string,
): Promise<{ id: string; slug: string }[]> {
  const rows = await sql`select id, slug from ${sql(TABLE[kind])} order by slug`;
  const orphans = rows.filter((r) => !matched.has(String(r.id))).map((r) => ({ id: String(r.id), slug: String(r.slug) }));
  if (orphans.length && contentFileCount === 0) {
    throw new ValidationError(
      `No posts, pages or series found in ${folder}, but the site has some. Publishing stopped rather than removing everything; check the content folder.`,
    );
  }
  return orphans;
}
