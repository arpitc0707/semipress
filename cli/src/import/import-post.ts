// cli/src/import/import-post.ts
// `semi import <url>`: a public post becomes posts/<slug>/post.md, with its
// images stored beside it. Formatting is converted; the words are never changed.
// See docs/specs/2026-12-11-guided-setup-design.md.
import fs from "node:fs/promises";
import path from "node:path";
import { stringify } from "yaml";
import { assertNotReserved, assertValidSlug } from "../sync/shared.js";
import { ValidationError } from "../errors.js";
import { extractArticle } from "./extract.js";
import { htmlToMarkdown } from "./to-markdown.js";
import { ImportError, type Article } from "./types.js";

export type ImportDeps = {
  fetchPage(url: string): Promise<{ html: string; url: string }>;
  downloadImage(url: string): Promise<{ bytes: Buffer; contentType: string }>;
  /** A real browser, for pages that only show their text after JavaScript runs. */
  renderPage?(url: string): Promise<{ html: string; url: string }>;
};

export type ImportOptions = { url: string; contentDir: string; slug?: string; draft?: boolean };

export type ImportReport = {
  slug: string;
  file: string;
  title: string;
  platform: Article["platform"];
  date?: string;
  status: "published" | "draft";
  words: number;
  images: { saved: { source: string; file: string }[]; kept: { source: string; reason: string }[] };
  dropped: string[];
};

const EXT_FOR_TYPE: Record<string, string[]> = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/gif": [".gif"],
  "image/webp": [".webp"],
  "image/avif": [".avif"],
};
const TYPE_FOR_EXT: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif" };

// The last part of the address, looking inside an encoded address (a CDN's "fetch/.../https%3A%2F%2F...%2Fphoto.jpg").
function baseName(src: string): string {
  let pathname = src;
  try {
    pathname = new URL(src).pathname;
  } catch {
    /* use as is */
  }
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    /* use as is */
  }
  const last = decoded.split("/").filter(Boolean).pop() ?? "image";
  return last.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+/, "") || "image";
}

const exists = (p: string) => fs.access(p).then(() => true, () => false);

async function readArticle(opts: ImportOptions, deps: ImportDeps): Promise<Article> {
  const first = await deps.fetchPage(opts.url);
  try {
    return extractArticle(first.html, first.url);
  } catch (err) {
    if (!(err instanceof ImportError) || err.code !== "no-article" || !deps.renderPage) throw err;
    const second = await deps.renderPage(opts.url);
    return extractArticle(second.html, second.url);
  }
}

export async function importPost(opts: ImportOptions, deps: ImportDeps): Promise<ImportReport> {
  const contentDir = path.resolve(opts.contentDir);
  if (opts.slug !== undefined) {
    assertValidSlug(opts.slug, "--slug");
    assertNotReserved(opts.slug, "post", "--slug");
  }
  const article = await readArticle(opts, deps);
  const slug = opts.slug ?? article.slug;
  assertValidSlug(slug, article.url);
  assertNotReserved(slug, "post", article.url);

  const postDir = path.join(contentDir, "posts", slug);
  if (await exists(postDir)) {
    throw new ValidationError(`A post called "${slug}" already exists in ${path.join(contentDir, "posts")}. Nothing was changed. Use --slug to give this one another name.`);
  }

  const images: ImportReport["images"] = { saved: [], kept: [] };
  const imageDir = path.join(postDir, "images");
  const bySource = new Map<string, string>();
  const used = new Set<string>();
  const pending: { file: string; bytes: Buffer }[] = [];

  const body = await htmlToMarkdown(article.bodyHtml, async (src) => {
    if (bySource.has(src)) return bySource.get(src)!;
    if (!/^https?:/i.test(src)) return src;
    let got;
    try {
      got = await deps.downloadImage(src);
    } catch (err) {
      images.kept.push({ source: src, reason: `couldn't be downloaded (${(err as Error).message})` });
      return src;
    }
    const name = baseName(src);
    const ext = path.extname(name).toLowerCase();
    const type = EXT_FOR_TYPE[got.contentType] ? got.contentType : !got.contentType || got.contentType === "application/octet-stream" ? TYPE_FOR_EXT[ext] : undefined;
    if (!type) {
      images.kept.push({ source: src, reason: "is not a PNG, JPG, GIF, WebP or AVIF file, which is what Semipress stores" });
      return src;
    }
    const exts = EXT_FOR_TYPE[type];
    const stem = exts.includes(ext) ? name.slice(0, -ext.length) : name;
    const finalExt = exts.includes(ext) ? ext : exts[0];
    let file = `${stem}${finalExt}`;
    for (let n = 2; used.has(file.toLowerCase()); n++) file = `${stem}-${n}${finalExt}`;
    used.add(file.toLowerCase());
    pending.push({ file, bytes: got.bytes });
    const rel = `images/${file}`;
    bySource.set(src, rel);
    images.saved.push({ source: src, file: rel });
    return rel;
  });

  const front: Record<string, unknown> = { title: article.title };
  if (article.subtitle) front.subtitle = article.subtitle;
  front.slug = slug;
  if (article.description) front.description = article.description;
  front.status = opts.draft ? "draft" : "published";
  if (article.date) front.publish_at = article.date;
  const file = path.join(postDir, "post.md");
  const text = `---\n${stringify(front, { lineWidth: 0 })}---\n\n${body}`;

  try {
    await fs.mkdir(postDir, { recursive: true });
    if (pending.length) await fs.mkdir(imageDir, { recursive: true });
    for (const p of pending) await fs.writeFile(path.join(imageDir, p.file), p.bytes);
    await fs.writeFile(file, text);
  } catch (err) {
    await fs.rm(postDir, { recursive: true, force: true });
    throw err;
  }

  return {
    slug,
    file,
    title: article.title,
    platform: article.platform,
    date: article.date,
    status: front.status as "published" | "draft",
    words: body.split(/\s+/).filter(Boolean).length,
    images,
    dropped: article.dropped,
  };
}
