// cli/src/content/post-images.ts
// Images stored next to a post (posts/<folder>/images/photo.png) and written as
// ordinary Markdown: ![alt](images/photo.png). `semi publish` uploads each one to
// the public "post-images" bucket under a name made from its contents, so the same
// file always has the same address and the Studio can work that address out
// without asking the database. See docs/specs/2026-12-11-guided-setup-design.md.
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { visit } from "unist-util-visit";
import type { Root } from "mdast";
import { ValidationError } from "../errors.js";

export const POST_IMAGE_BUCKET = "post-images";
export const MAX_POST_IMAGE_BYTES = 10 * 1024 * 1024;

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
};

export type LocalImageRef = { url: string; start: number; end: number };

export type PostImage = {
  /** The address as written in the Markdown. */
  url: string;
  /** The file, relative to the content folder. */
  rel: string;
  abs: string;
  bytes: Buffer;
  hash: string;
  contentType: string;
  /** Name in the bucket: the first 16 hex digits of the file's SHA-256, plus its extension. */
  storagePath: string;
};

// Web, root-relative, protocol-relative, data and in-page addresses aren't files here.
const isLocal = (url: string) => url !== "" && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(url);

export function collectLocalImages(tree: Root): LocalImageRef[] {
  const refs: LocalImageRef[] = [];
  visit(tree, "image", (node) => {
    if (isLocal(node.url) && node.position) {
      refs.push({ url: node.url, start: node.position.start.offset ?? 0, end: node.position.end.offset ?? 0 });
    }
  });
  return refs;
}

export function postImageUrl(supabaseUrl: string, storagePath: string): string {
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${POST_IMAGE_BUCKET}/${storagePath}`;
}

export function imageStoragePath(bytes: Buffer, ext: string): string {
  return `${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}${ext}`;
}

function decode(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

/** Reads and checks every local image a post uses. One entry per distinct address. */
export async function loadPostImages(tree: Root, contentDir: string, postFile: string): Promise<PostImage[]> {
  const postDir = path.dirname(postFile);
  const where = path.relative(contentDir, postFile);
  const out = new Map<string, PostImage>();
  for (const { url } of collectLocalImages(tree)) {
    if (out.has(url)) continue;
    const clean = decode(url.split(/[?#]/)[0]);
    const abs = path.resolve(postDir, clean);
    if (abs !== postDir && !abs.startsWith(postDir + path.sep)) {
      throw new ValidationError(`The image "${url}" in ${where} must be inside the post's own folder (put it in ${path.relative(contentDir, postDir)}/images/).`);
    }
    const ext = path.extname(abs).toLowerCase();
    const contentType = TYPES[ext];
    if (!contentType) {
      throw new ValidationError(`The image "${url}" in ${where} must be a PNG, JPG, GIF, WebP or AVIF file.`);
    }
    let bytes: Buffer;
    try {
      // A link inside the folder that points outside it isn't "inside the post's own folder".
      const real = await fs.realpath(abs);
      const realDir = await fs.realpath(postDir);
      if (!real.startsWith(realDir + path.sep)) {
        throw new ValidationError(`The image "${url}" in ${where} is a shortcut to a file outside the post's own folder. Copy the picture into ${path.relative(contentDir, postDir)}/images/ instead.`);
      }
      bytes = await fs.readFile(abs);
    } catch (err) {
      if (err instanceof ValidationError) throw err;
      throw new ValidationError(`The image "${url}" in ${where} isn't there: expected the file at ${path.relative(contentDir, abs)}.`);
    }
    if (bytes.length > MAX_POST_IMAGE_BYTES) {
      throw new ValidationError(`The image "${url}" in ${where} is over 10 MB. Make it smaller before publishing.`);
    }
    const storagePath = imageStoragePath(bytes, ext);
    out.set(url, {
      url,
      rel: path.relative(contentDir, abs),
      abs,
      bytes,
      hash: storagePath.slice(0, 16),
      contentType,
      storagePath,
    });
  }
  return [...out.values()];
}

/** Points the tree's local images at their new addresses (url → address). */
export function rewriteImageUrls(tree: Root, urls: Map<string, string>): void {
  visit(tree, "image", (node) => {
    const next = urls.get(node.url);
    if (next) node.url = next;
  });
}

/** The same rewrite on the Markdown text, so body_md carries working addresses. */
export function rewriteImageMarkdown(body: string, refs: LocalImageRef[], urls: Map<string, string>): string {
  let out = body;
  for (const ref of [...refs].sort((a, b) => b.start - a.start)) {
    const next = urls.get(ref.url);
    if (!next) continue;
    const slice = out.slice(ref.start, ref.end);
    const at = slice.lastIndexOf(ref.url);
    if (at === -1) continue;
    out = out.slice(0, ref.start + at) + next + out.slice(ref.start + at + ref.url.length);
  }
  return out;
}
