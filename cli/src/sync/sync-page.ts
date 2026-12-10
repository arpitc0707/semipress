// cli/src/sync/sync-page.ts
import fs from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter } from "../content/frontmatter.js";
import { parseBody } from "../content/parse-markdown.js";
import { renderHtml } from "../content/render-html.js";
import { checkDirectives, directiveFingerprint, EMPTY_RUNTIME, type DirectiveRuntime } from "../extensions/directives.js";
import { getSql } from "../db.js";
import { assertNotReserved, assertValidSlug, sha256, type SyncAction } from "./shared.js";
import { findRow, readPreviousSlugs, writeRedirects } from "./identity.js";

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
  contentDir: string,
  opts: { dryRun?: boolean; directives?: DirectiveRuntime; warn?: (message: string, source?: string) => void } = {},
): Promise<{ action: SyncAction; slug: string; previousSlug?: string; id?: string }> {
  const raw = await fs.readFile(filePath, "utf8");
  const { data, body } = parseFrontmatter(raw);
  const slug = validatePage(data, filePath);
  const previousSlugs = readPreviousSlugs(data.previous_slugs, slug, filePath);
  const sourcePath = path.relative(contentDir, filePath);

  const tree = parseBody(body);
  const directives = opts.directives ?? EMPTY_RUNTIME;
  checkDirectives(tree, directives, path.relative(contentDir, filePath), opts.warn ?? (() => {}));
  const fingerprint = directiveFingerprint(tree, directives);
  const contentHash = fingerprint ? sha256(raw + "\u0000" + fingerprint) : sha256(raw);
  const sql = getSql();
  // Found by file, then slug, then previous_slugs (see identity.ts).
  const existing = await findRow(sql, "page", { sourcePath, slug, previousSlugs, filePath, columns: ["content_hash"] });
  const previousSlug = existing && existing.slug !== slug ? existing.slug : undefined;
  const moved = !!existing && existing.source_path !== sourcePath;
  const base = { slug, ...(previousSlug ? { previousSlug } : {}), ...(existing ? { id: existing.id } : {}) };
  if (existing && existing.content_hash === contentHash && !previousSlug && !moved) {
    return { action: "unchanged", ...base };
  }

  if (opts.dryRun) {
    return { action: "would-sync", ...base };
  }

  const bodyHtml = renderHtml(tree, new Map(), new Map(), directives, path.relative(contentDir, filePath));
  const title = String(data.title ?? "");
  const description = data.description ? String(data.description) : null;
  const comments = Boolean(data.comments);

  let id = existing?.id ?? "";
  await sql.begin(async (tx) => {
    if (existing) {
      await tx`
        update page set
          slug = ${slug}, title = ${title}, description = ${description}, body_md = ${body},
          body_html = ${bodyHtml}, content_hash = ${contentHash}, comments_enabled = ${comments},
          source_path = ${sourcePath}, updated_at = now()
        where id = ${existing.id}
      `;
    } else {
      const [row] = await tx`
        insert into page (slug, title, description, body_md, body_html, content_hash, comments_enabled, source_path)
        values (${slug}, ${title}, ${description}, ${body}, ${bodyHtml}, ${contentHash}, ${comments}, ${sourcePath})
        returning id
      `;
      id = String(row.id);
    }
    // Pages are live once published, so a slug changed in place redirects too.
    const redirectFrom = [...previousSlugs, ...(previousSlug && !previousSlugs.includes(previousSlug) ? [previousSlug] : [])];
    await writeRedirects(tx, "page", id, slug, redirectFrom);
  });

  return { action: "synced", ...base, id };
}
