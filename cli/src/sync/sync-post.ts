// cli/src/sync/sync-post.ts
import fs from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter } from "../content/frontmatter.js";
import { parseBody } from "../content/parse-markdown.js";
import { renderHtml } from "../content/render-html.js";
import { renderDiagramToPng } from "../diagrams/render-diagram.js";
import { getSql, getStorageClient } from "../db.js";
import { ValidationError, NetworkError } from "../errors.js";
import { assertNotReserved, assertValidSlug, sha256, type SyncAction } from "./shared.js";
import type { Root } from "mdast";

// Must be diagrams/<topic>/<file>, exactly one subfolder deep — same shape
// the DB's diagram_source_path_in_topic_folder constraint enforces.
const DIAGRAM_SRC_RE = /^diagrams\/[^/]+\/[^/]+$/;

// Bump whenever renderDiagramToPng's output changes for reasons other than
// the source file's own bytes (e.g. a watermark/crop/sizing tweak) — folded
// into each diagram's content hash below, so a pipeline-only change still
// invalidates the cache and forces every diagram to re-render.
const RENDERER_VERSION = "7";

function collectDiagramSrcs(tree: Root): string[] {
  const srcs: string[] = [];
  for (const node of tree.children) {
    if (node.type === "leafDirective" && (node as any).name === "diagram") {
      srcs.push((node as any).attributes.src);
    }
  }
  return srcs;
}

function validateDiagramSrc(src: string, filePath: string): void {
  if (!DIAGRAM_SRC_RE.test(src)) {
    throw new ValidationError(`Invalid diagram src "${src}" in ${filePath}: must be diagrams/<topic>/<file>`);
  }
}

// previous_slugs: a list of valid slugs other than the post's own.
function readPreviousSlugs(value: unknown, slug: string, filePath: string): string[] {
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

export async function syncPost(
  filePath: string,
  contentDir: string,
  opts: { dryRun?: boolean; watermark?: { absPath: string; bytes: Buffer } | null } = {},
): Promise<{ action: SyncAction; slug: string; sources: string[]; previousSlug?: string; id?: string }> {
  const raw = await fs.readFile(filePath, "utf8");
  const { data, body } = parseFrontmatter(raw);
  // The watermark (from site.yml) is part of every diagram's rendered output,
  // so its bytes feed each diagram hash: swapping it re-renders them all.
  const watermarkHash = opts.watermark ? sha256(opts.watermark.bytes) : "none";
  const slug = String(data.slug ?? "");
  assertValidSlug(slug, filePath);
  assertNotReserved(slug, "post", filePath);

  // Mirrors the DB constraint post_series_order_pairing. Checked first, before
  // any database access, so a dry run (and the Studio) reports it by file.
  const hasSeries = data.series !== undefined && data.series !== null && data.series !== "";
  const hasOrder = data.series_order !== undefined && data.series_order !== null && data.series_order !== "";
  if (hasSeries !== hasOrder) {
    throw new ValidationError(
      `series and series_order must be set together or omitted together in ${filePath}: ${hasSeries ? `series "${data.series}" has no series_order` : "series_order is set but series is missing"} (post "${slug}")`,
    );
  }

  const sql = getSql();

  const tree = parseBody(body);
  const diagramSrcs = collectDiagramSrcs(tree);
  // Every content-folder file that feeds this post, relative to the content
  // folder: the post itself plus each diagram it references. The Studio
  // commits exactly these files after a publish.
  const sourcePath = path.relative(contentDir, filePath);
  const sources = [sourcePath, ...diagramSrcs];

  // A diagram's source_path (e.g. "diagrams/schema-design/composite-key.mmd")
  // is relative to contentDir, not to the post's own folder — diagrams live
  // in one master diagrams/ folder, shared across posts, and are never moved.
  //
  // Validate and hash every referenced diagram's current file BEFORE the
  // skip-check below: editing only a diagram's HTML/SVG must still cause the
  // post that references it to be treated as changed, even though the raw
  // post.md bytes haven't changed. We read each diagram exactly once here
  // and reuse this hash everywhere else in this function instead of
  // re-reading or re-hashing the file.
  const diagramFileHashes = new Map<string, string>();
  for (const src of diagramSrcs) {
    validateDiagramSrc(src, filePath);
    const diagramPath = path.join(contentDir, src);
    const sourceBytes = await fs.readFile(diagramPath);
    diagramFileHashes.set(src, sha256(Buffer.concat([sourceBytes, Buffer.from("\u0000" + RENDERER_VERSION + "\u0000" + watermarkHash)])));
  }

  // post.content_hash now guards "raw post + all its diagrams' content", not
  // just the raw post.md bytes — otherwise a diagram-only edit would never
  // trigger a resync of the post that uses it.
  const contentHash = sha256(
    raw + "\u0000" + diagramSrcs.map((s) => diagramFileHashes.get(s)!).join("\u0000"),
  );

  const previousSlugs = readPreviousSlugs(data.previous_slugs, slug, filePath);

  // A post's row is found by its file, then by its slug, then by one of its
  // previous_slugs, so a post whose slug changed, whose folder was renamed,
  // or both (the Studio records the old slug in previous_slugs), updates its
  // existing row and keeps its id.
  const COLS = sql`id, slug, source_path, content_hash, published_at`;
  const [byPath] = await sql`select ${COLS} from post where source_path = ${sourcePath}`;
  const [bySlug] = byPath?.slug === slug ? [byPath] : await sql`select ${COLS} from post where slug = ${slug}`;
  if (byPath && bySlug && bySlug.id !== byPath.id) {
    throw new ValidationError(`The slug "${slug}" in ${filePath} is already used by another post (${bySlug.source_path})`);
  }
  let existing = byPath ?? bySlug;
  if (!existing && previousSlugs.length) {
    const byPrevious = await sql`select ${COLS} from post where slug = any(${previousSlugs})`;
    if (byPrevious.length > 1) {
      throw new ValidationError(`previous_slugs in ${filePath} match more than one post (${byPrevious.map((r) => r.slug).join(", ")})`);
    }
    existing = byPrevious[0];
  }
  const previousSlug = existing && existing.slug !== slug ? String(existing.slug) : undefined;
  const moved = Boolean(existing) && existing.source_path !== sourcePath;
  const base = { slug, sources, ...(previousSlug ? { previousSlug } : {}), ...(existing ? { id: String(existing.id) } : {}) };
  if (existing && existing.content_hash === contentHash && !previousSlug && !moved) {
    return { action: "unchanged", ...base };
  }

  // Validated before the dry-run short-circuit below so a dry run surfaces
  // this problem too, instead of hiding it until a real publish.
  const seriesSlug = data.series ? String(data.series) : null;
  const seriesRow = seriesSlug ? (await sql`select id from series where slug = ${seriesSlug}`)[0] : null;
  if (seriesSlug && !seriesRow) {
    throw new ValidationError(`Unknown series "${seriesSlug}" referenced by post "${slug}" in ${filePath}`);
  }

  if (opts.dryRun) {
    return { action: "would-sync", ...base };
  }

  const diagramUrls = new Map<string, string>();
  const diagramDims = new Map<string, { width: number; height: number }>();
  const storage = getStorageClient();
  for (const src of diagramSrcs) {
    const diagramPath = path.join(contentDir, src);
    const diagramHash = diagramFileHashes.get(src)!;

    // Diagrams are looked up by source_path alone — never by post — since a
    // diagram isn't owned by any one post.
    const [existingDiagram] = await sql`select id, content_hash, png_url, width, height from diagram where source_path = ${src}`;

    if (existingDiagram && existingDiagram.content_hash === diagramHash) {
      diagramUrls.set(src, existingDiagram.png_url);
      diagramDims.set(src, { width: existingDiagram.width, height: existingDiagram.height });
    } else {
      const { png, width, height } = await renderDiagramToPng(diagramPath, { watermarkPath: opts.watermark?.absPath });
      // Storage path mirrors the diagram's own identity, not the post's slug
      // — the same diagram's PNG must resolve to the same URL for every post
      // that uses it.
      const storagePath = `${src.replace(/^diagrams\//, "")}.png`;
      const { error } = await storage.storage
        .from("diagrams")
        .upload(storagePath, png, { contentType: "image/png", upsert: true });
      if (error) throw new NetworkError(`failed to upload diagram ${src}: ${error.message}`);
      const { data: publicUrlData } = storage.storage.from("diagrams").getPublicUrl(storagePath);
      diagramUrls.set(src, publicUrlData.publicUrl);
      diagramDims.set(src, { width, height });
    }
  }

  const bodyHtml = renderHtml(tree, diagramUrls, diagramDims);

  const status = String(data.status ?? "draft");
  const isFirstPublish = status === "published" && !existing?.published_at;

  let postId = existing ? String(existing.id) : "";
  await sql.begin(async (tx) => {
    const v = {
      title: String(data.title ?? ""),
      subtitle: data.subtitle ? String(data.subtitle) : null,
      level: data.level ? String(data.level) : null,
      description: data.description ? String(data.description) : null,
      summary: data.summary ? String(data.summary) : null,
      answers: tx.json((data.answers ?? []) as never),
      faq: tx.json((data.faq ?? []) as never),
      seriesId: seriesRow?.id ?? null,
      seriesOrder: (data.series_order as number | null | undefined) ?? null,
      publishAt: (data.publish_at as string | Date | null | undefined) ?? null,
    };
    if (existing) {
      // Updated by id, so a changed slug or a moved folder keeps the row.
      await tx`
        update post set
          slug = ${slug}, title = ${v.title}, subtitle = ${v.subtitle}, level = ${v.level},
          description = ${v.description}, summary = ${v.summary}, answers = ${v.answers}, faq = ${v.faq},
          series_id = ${v.seriesId}, series_order = ${v.seriesOrder},
          status = ${status}, publish_at = ${v.publishAt},
          published_at = coalesce(published_at, ${isFirstPublish ? tx`now()` : null}),
          source_path = ${sourcePath}, body_md = ${body}, body_html = ${bodyHtml},
          content_hash = ${contentHash}, comments_enabled = ${data.comments !== false},
          email = ${Boolean(data.email)}, updated_at = now()
        where id = ${existing.id}
      `;
    } else {
      const [inserted] = await tx`
        insert into post (
          slug, title, subtitle, level, description, summary, answers, faq,
          series_id, series_order, status, publish_at, published_at,
          source_path, body_md, body_html, content_hash, comments_enabled, email
        ) values (
          ${slug}, ${v.title}, ${v.subtitle}, ${v.level}, ${v.description}, ${v.summary}, ${v.answers}, ${v.faq},
          ${v.seriesId}, ${v.seriesOrder}, ${status}, ${v.publishAt}, ${isFirstPublish ? tx`now()` : null},
          ${sourcePath}, ${body}, ${bodyHtml}, ${contentHash}, ${data.comments !== false}, ${Boolean(data.email)}
        )
        returning id
      `;
      postId = String(inserted.id);
    }
    const post = { id: postId };

    // Old addresses redirect to this post: every slug in previous_slugs, plus
    // the slug a published post had until now (a rename made outside the
    // Studio, without previous_slugs). Keyed by post id, so a post renamed
    // twice sends both old addresses to its current one. Redirects are only
    // added; one goes when its slug is used again (a new post took the
    // address, or this post was renamed back) or when the post is deleted.
    await tx`delete from post_slug_redirect where old_slug = ${slug}`;
    const redirectFrom = [...previousSlugs, ...(previousSlug && existing?.published_at && !previousSlugs.includes(previousSlug) ? [previousSlug] : [])];
    for (const old of redirectFrom) {
      await tx`
        insert into post_slug_redirect (old_slug, post_id) values (${old}, ${postId})
        on conflict (old_slug) do update set post_id = excluded.post_id
      `;
    }

    const diagramIds: string[] = [];
    for (const src of diagramSrcs) {
      const dims = diagramDims.get(src)!;
      // Upsert the diagram by source_path alone (its identity) — not scoped
      // to this post, since the same diagram may already be linked to others.
      // Reuse the hash computed in the pre-check above instead of re-reading
      // and re-hashing the file a second time.
      const [diagram] = await tx`
        insert into diagram (source_path, png_url, width, height, content_hash)
        values (${src}, ${diagramUrls.get(src)!}, ${dims.width}, ${dims.height}, ${diagramFileHashes.get(src)!})
        on conflict (source_path) do update set
          png_url = excluded.png_url, width = excluded.width, height = excluded.height,
          content_hash = excluded.content_hash, updated_at = now()
        returning id
      `;
      diagramIds.push(diagram.id);
      await tx`
        insert into post_diagram (post_id, diagram_id)
        values (${post.id}, ${diagram.id})
        on conflict do nothing
      `;
    }

    // Drop links to diagrams this post no longer references. The diagrams
    // themselves stay — deleting one that's still used elsewhere is blocked
    // by the diagram_block_shared_delete trigger, not this sync.
    await tx`
      delete from post_diagram
      where post_id = ${post.id}
        and diagram_id != all(${diagramIds}::uuid[])
    `;
  });

  return { action: "synced", ...base, id: postId };
}
