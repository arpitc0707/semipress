import fs from "node:fs/promises";
import path from "node:path";
import { StudioError } from "./errors";
import { FOLDER_RE, hashText, postPath } from "./posts";
import { rebuildPost } from "./frontmatter-edit";
import { parseFrontmatter } from "@semipress/cli/lib";
import { assertCanRename, renamePostFolder } from "./rename";
import type { CommitOutcome } from "./publish-flow";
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

// Saving a new slug also renames the post's folder to match and commits the
// rename; the response's `folder` is where the post now lives. The new
// folder name is checked before anything is written.
export async function savePost(
  contentDir: string,
  folder: string,
  input: MarkdownSaveInput,
): Promise<{ hash: string; folder: string; rename?: CommitOutcome }> {
  const next = input.changes.slug;
  let base: Record<string, unknown> = {};
  try {
    base = parseFrontmatter(input.baseRaw).data;
  } catch {
    base = {};
  }
  const slugChanged = typeof next === "string" && FOLDER_RE.test(next) && next !== base.slug;
  // An invalid slug saves without renaming; publishing reports it.
  const renameTo = slugChanged && next !== folder ? (next as string) : null;
  if (renameTo) await assertCanRename(contentDir, folder, renameTo);
  const changes = slugChanged ? withPreviousSlug(input.changes, base, next as string) : input.changes;
  const { hash } = await saveMarkdownFile(postPath(contentDir, folder), { ...input, changes }, { notFound: `Post "${folder}" not found` });
  if (!renameTo) return { hash, folder };
  const { commit } = await renamePostFolder(contentDir, folder, renameTo);
  return { hash, folder: renameTo, rename: commit };
}

// A published or scheduled post's old slug goes into previous_slugs, so
// publishing links the renamed file to its row and the old address
// redirects. Renaming back to an old slug takes it off the list.
// `live` defaults to the post's status; pages and series are live once
// published, so they always record the old slug.
export function withPreviousSlug(
  changes: FrontmatterChanges,
  base: Record<string, unknown>,
  nextSlug: string,
  live = base.status === "published" || base.status === "scheduled",
): FrontmatterChanges {
  const current = "previous_slugs" in changes ? changes.previous_slugs : base.previous_slugs;
  const list = Array.isArray(current) ? current.map(String) : [];
  const oldSlug = typeof base.slug === "string" ? base.slug : "";
  const updated = [...list, ...(live && oldSlug && !list.includes(oldSlug) ? [oldSlug] : [])].filter((s) => s !== nextSlug);
  const same = updated.length === list.length && updated.every((s, i) => s === list[i]);
  if (same) return changes;
  return { ...changes, previous_slugs: updated.length ? updated : undefined };
}
