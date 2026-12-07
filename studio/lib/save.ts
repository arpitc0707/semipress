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

export type MarkdownSaveInput = { baseRaw: string; changes: FrontmatterChanges; body: string; force?: boolean };

// Saves a Markdown file with frontmatter. baseRaw is the file as the editor
// loaded it. If the file on disk differs, someone else edited it: refuse
// unless the author chose "Keep mine". `check` sees the result before it is
// written and throws to refuse it.
export async function saveMarkdownFile(
  file: string,
  input: MarkdownSaveInput,
  options: { notFound: string; check?: (next: string) => void },
): Promise<{ hash: string }> {
  const current = await fs.readFile(file, "utf8").catch(() => {
    throw new StudioError(options.notFound, 404);
  });
  if (!input.force && hashText(current) !== hashText(input.baseRaw)) {
    throw new StudioError("This file changed outside the Studio", 409);
  }
  const next = rebuildPost(input.baseRaw, input.changes, input.body);
  options.check?.(next);
  if (next !== current) await writeAtomic(file, next);
  return { hash: hashText(next) };
}

export async function savePost(contentDir: string, folder: string, input: MarkdownSaveInput): Promise<{ hash: string }> {
  return saveMarkdownFile(postPath(contentDir, folder), input, { notFound: `Post "${folder}" not found` });
}
