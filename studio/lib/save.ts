import fs from "node:fs/promises";
import path from "node:path";
import { StudioError } from "./errors";
import { hashText, postPath } from "./posts";
import { rebuildPost } from "./frontmatter-edit";
import type { FrontmatterChanges } from "./diff";

// Write a temp file next to the target, then rename: a crash can't leave a half-written post.md.
export async function writeAtomic(file: string, content: string): Promise<void> {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  await fs.writeFile(tmp, content, "utf8");
  await fs.rename(tmp, file);
}

// baseRaw is the file as the editor loaded it. If the file on disk differs,
// someone else edited it: refuse unless the author chose "Keep mine".
export async function savePost(
  contentDir: string,
  folder: string,
  input: { baseRaw: string; changes: FrontmatterChanges; body: string; force?: boolean },
): Promise<{ hash: string }> {
  const file = postPath(contentDir, folder);
  const current = await fs.readFile(file, "utf8").catch(() => {
    throw new StudioError(`Post "${folder}" not found`, 404);
  });
  if (!input.force && hashText(current) !== hashText(input.baseRaw)) {
    throw new StudioError("This file changed outside the Studio", 409);
  }
  const next = rebuildPost(input.baseRaw, input.changes, input.body);
  if (next !== current) await writeAtomic(file, next);
  return { hash: hashText(next) };
}
