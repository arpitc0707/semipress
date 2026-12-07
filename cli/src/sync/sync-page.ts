// cli/src/sync/sync-page.ts
import fs from "node:fs/promises";
import { parseFrontmatter } from "../content/frontmatter.js";
import { parseBody } from "../content/parse-markdown.js";
import { renderHtml } from "../content/render-html.js";
import { getSql } from "../db.js";
import { assertNotReserved, assertValidSlug, sha256, type SyncAction } from "./shared.js";

// The checks a page's frontmatter must pass to publish. Shared with the Studio,
// which runs them before saving. Returns the slug.
export function validatePage(data: Record<string, unknown>, filePath: string): string {
  const slug = String(data.slug ?? "");
  assertValidSlug(slug, filePath);
  assertNotReserved(slug, "page", filePath);
  return slug;
}

export async function syncPage(
  filePath: string,
  opts: { dryRun?: boolean } = {},
): Promise<{ action: SyncAction; slug: string }> {
  const raw = await fs.readFile(filePath, "utf8");
  const { data, body } = parseFrontmatter(raw);
  const slug = validatePage(data, filePath);

  const contentHash = sha256(raw);
  const sql = getSql();
  const [existing] = await sql`select content_hash from page where slug = ${slug}`;
  if (existing && existing.content_hash === contentHash) {
    return { action: "unchanged", slug };
  }

  if (opts.dryRun) {
    return { action: "would-sync", slug };
  }

  const tree = parseBody(body);
  const bodyHtml = renderHtml(tree, new Map());

  await sql`
    insert into page (slug, title, description, body_md, body_html, content_hash, comments_enabled)
    values (${slug}, ${String(data.title ?? "")}, ${data.description ? String(data.description) : null}, ${body}, ${bodyHtml}, ${contentHash}, ${Boolean(data.comments)})
    on conflict (slug) do update set
      title = excluded.title, description = excluded.description, body_md = excluded.body_md,
      body_html = excluded.body_html, content_hash = excluded.content_hash,
      comments_enabled = excluded.comments_enabled, updated_at = now()
  `;

  return { action: "synced", slug };
}
