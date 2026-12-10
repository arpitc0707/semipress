// studio/lib/extension-files.ts
// The file operations a Studio panel may run, confined to its extension's
// content folder. See the design's §10.
import fs from "node:fs/promises";
import path from "node:path";
import { StudioError } from "./errors";

export const MAX_WRITE_BYTES = 10 * 1024 * 1024;
export type Entry = { path: string; type: "file" | "dir" };
type Encoding = "utf8" | "base64";

const outside = (rel: string) => new StudioError(`"${rel}" must be a path inside the extension's folder.`, 400);

function isInside(realRoot: string, real: string): boolean {
  const relReal = path.relative(realRoot, real);
  return relReal !== ".." && !relReal.startsWith(".." + path.sep) && !path.isAbsolute(relReal);
}

// Resolves `rel` inside `root` without creating anything. Every part of the
// path that exists is checked: a symlink must resolve (a dangling one is
// refused, since a write would follow it) and land inside the root.
export async function resolveInside(root: string, rel: unknown): Promise<string> {
  if (typeof rel !== "string" || !rel) throw new StudioError("Expected a path.", 400);
  if (path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.includes("\0")) throw outside(rel);
  const segments = rel.split(/[\\/]+/).filter(Boolean);
  if (segments.includes("..")) throw outside(rel);
  const full = path.join(root, rel);
  let realRoot: string;
  try {
    realRoot = await fs.realpath(root);
  } catch {
    throw new StudioError("The extension's folder doesn't exist.", 404);
  }
  let probe = root;
  for (const segment of segments) {
    probe = path.join(probe, segment);
    let stat;
    try {
      stat = await fs.lstat(probe);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") break;
      throw err;
    }
    let real: string;
    try {
      real = await fs.realpath(probe);
    } catch {
      // Only a symlink can exist yet fail to resolve: a dangling one.
      throw outside(rel);
    }
    if (!isInside(realRoot, real)) throw outside(rel);
    if (!stat.isSymbolicLink() && !stat.isDirectory()) break;
  }
  return full;
}

function encodingOf(value: unknown): Encoding {
  if (value === undefined || value === "utf8" || value === "base64") return (value as Encoding) ?? "utf8";
  throw new StudioError('encoding must be "utf8" or "base64".', 400);
}

export async function listEntries(root: string, dir?: unknown): Promise<Entry[]> {
  const abs = dir === undefined || dir === "" ? root : await resolveInside(root, dir);
  const prefix = dir ? String(dir).replace(/\\/g, "/").replace(/\/+$/, "") : "";
  const entries = await fs.readdir(abs, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => !e.name.startsWith(".") && (e.isFile() || e.isDirectory()))
    .map((e): Entry => ({ path: prefix ? `${prefix}/${e.name}` : e.name, type: e.isDirectory() ? "dir" : "file" }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export async function readEntry(root: string, rel: unknown, encoding?: unknown): Promise<{ content: string }> {
  const full = await resolveInside(root, rel);
  const enc = encodingOf(encoding);
  try {
    return { content: (await fs.readFile(full)).toString(enc) };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") throw new StudioError(`${String(rel)} doesn't exist.`, 404);
    throw err;
  }
}

export async function writeEntry(root: string, rel: unknown, content: unknown, encoding?: unknown): Promise<{ path: string }> {
  const full = await resolveInside(root, rel);
  if (typeof content !== "string") throw new StudioError("Expected content as a string.", 400);
  const bytes = Buffer.from(content, encodingOf(encoding));
  if (bytes.length > MAX_WRITE_BYTES) throw new StudioError("That file is over 10 MB.", 413);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, bytes);
  return { path: String(rel) };
}

export async function removeEntry(root: string, rel: unknown): Promise<Record<string, never>> {
  const full = await resolveInside(root, rel);
  try {
    await fs.unlink(full);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") throw new StudioError(`${String(rel)} doesn't exist.`, 404);
    throw err;
  }
  return {};
}
