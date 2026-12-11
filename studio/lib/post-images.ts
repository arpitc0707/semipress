// Images stored next to a post (posts/<folder>/images/...), served to the
// Studio's preview before anything is published.
import fs from "node:fs/promises";
import path from "node:path";
import { assertFolderName } from "./posts";
import { StudioError } from "./errors";

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
};

export const postImagePreviewUrl = (folder: string, url: string, version?: number) =>
  `/api/post-image?folder=${encodeURIComponent(folder)}&path=${encodeURIComponent(url)}${version ? `&v=${Math.round(version)}` : ""}`;

/** The file an image address in posts/<folder>/post.md points at, never outside that folder. */
export function resolvePostImage(contentDir: string, folder: string, url: string): { abs: string; type: string } {
  assertFolderName(folder);
  const postDir = path.join(contentDir, "posts", folder);
  let clean = url.split(/[?#]/)[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {
    /* keep it as written */
  }
  const abs = path.resolve(postDir, clean);
  if (!abs.startsWith(postDir + path.sep)) throw new StudioError("That image isn't inside the post's folder.", 400);
  const type = TYPES[path.extname(abs).toLowerCase()];
  if (!type) throw new StudioError("Only PNG, JPG, GIF, WebP and AVIF images can be shown.", 400);
  return { abs, type };
}

export async function readPostImage(contentDir: string, folder: string, url: string) {
  const { abs, type } = resolvePostImage(contentDir, folder, url);
  try {
    const real = await fs.realpath(abs);
    const realDir = await fs.realpath(path.join(contentDir, "posts", folder));
    if (!real.startsWith(realDir + path.sep)) throw new StudioError("That image isn't inside the post's folder.", 400);
    return { bytes: await fs.readFile(abs), type };
  } catch (err) {
    if (err instanceof StudioError) throw err;
    throw new StudioError("That image file isn't there.", 404);
  }
}
