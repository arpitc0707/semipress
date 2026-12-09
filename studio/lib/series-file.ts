// Series: series/<name>.yml with slug, title and blurb.
import fs from "node:fs/promises";
import path from "node:path";
import { Document, parseDocument } from "yaml";
import { validateSeries } from "@semipress/cli/lib";
import { StudioError } from "./errors";
import { FOLDER_RE, hashText, listPosts, postPath } from "./posts";
import { editYaml, rebuildPost, splitPost } from "./frontmatter-edit";
import { withPreviousSlug, writeAtomic } from "./save";
import { moveAndCommit } from "./rename";
import { withLock, type CommitOutcome } from "./publish-flow";
import { commitFiles, isRepo } from "./git";
import type { FrontmatterChanges } from "./diff";

// The only way the Studio turns a request into a series path.
export function seriesPath(contentDir: string, name: string): string {
  if (!FOLDER_RE.test(name)) throw new StudioError(`Invalid series name "${name}"`, 400);
  return path.join(contentDir, "series", `${name}.yml`);
}

function parseSeries(raw: string, name: string): Record<string, unknown> {
  const doc = parseDocument(raw);
  const data = doc.errors.length ? null : doc.toJS();
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new StudioError(`series/${name}.yml isn't a valid YAML mapping. Fix it in a text editor.`, 422);
  }
  return data as Record<string, unknown>;
}

export type SeriesSummary = { name: string; slug: string; title: string; blurb: string | null; posts: number; error?: string };

export async function listSeriesFiles(contentDir: string): Promise<SeriesSummary[]> {
  const dir = path.join(contentDir, "series");
  const files = (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".yml") && FOLDER_RE.test(f.slice(0, -4)));
  const posts = await listPosts(contentDir);
  const items = await Promise.all(
    files.map(async (file): Promise<SeriesSummary> => {
      const name = file.slice(0, -4);
      try {
        const data = parseSeries(await fs.readFile(path.join(dir, file), "utf8"), name);
        const slug = String(data.slug ?? "");
        return { name, slug, title: String(data.title ?? name), blurb: data.blurb ? String(data.blurb) : null, posts: posts.filter((p) => p.series === slug).length };
      } catch (err) {
        return { name, slug: "", title: name, blurb: null, posts: 0, error: (err as Error).message };
      }
    }),
  );
  return items.sort((a, b) => a.title.localeCompare(b.title));
}

export async function readSeriesFile(contentDir: string, name: string) {
  const raw = await fs.readFile(seriesPath(contentDir, name), "utf8").catch(() => {
    throw new StudioError(`Series "${name}" not found`, 404);
  });
  const data = parseSeries(raw, name);
  // The posts that use it, so the editor can say what a rename or delete touches.
  return { raw, hash: hashText(raw), data, posts: await postsInSeries(contentDir, String(data.slug ?? "")) };
}

// The posts whose `series:` names this slug, as folder names.
export async function postsInSeries(contentDir: string, slug: string): Promise<string[]> {
  return (await listPosts(contentDir)).filter((p) => p.series === slug).map((p) => p.folder);
}

// Saves title and blurb, rewriting only the changed lines. A new slug also
// renames series/<old>.yml to series/<new>.yml, records the old slug in
// previous_slugs (the old address redirects once published) and rewrites
// `series:` in every post that used it, all in one commit. Every post is read
// and rebuilt before anything is written.
export async function saveSeriesFile(
  contentDir: string,
  name: string,
  input: { baseRaw: string; changes: FrontmatterChanges; force?: boolean },
): Promise<{ hash: string; folder: string; rename?: CommitOutcome; posts?: string[] }> {
  const file = seriesPath(contentDir, name);
  const current = await fs.readFile(file, "utf8").catch(() => {
    throw new StudioError(`Series "${name}" not found`, 404);
  });
  if (!input.force && hashText(current) !== hashText(input.baseRaw)) {
    throw new StudioError("This file changed outside the Studio", 409);
  }
  const base = parseSeries(input.force ? current : input.baseRaw, name);
  const oldSlug = String(base.slug ?? "");
  const next = input.changes.slug;
  const slugChanged = typeof next === "string" && next !== oldSlug;
  if (slugChanged && !FOLDER_RE.test(next as string)) throw new StudioError("Slugs use lowercase letters, digits and hyphens only", 400);
  const newSlug = slugChanged ? (next as string) : oldSlug;
  const renameTo = slugChanged && newSlug !== name ? newSlug : null;
  if (renameTo && (await fs.stat(seriesPath(contentDir, renameTo)).then(() => true, () => false))) {
    throw new StudioError(`A file named "${renameTo}.yml" already exists in series/`, 422);
  }
  if (slugChanged && (await listSeriesFiles(contentDir)).some((s) => s.slug === newSlug && s.name !== name)) {
    throw new StudioError(`Another series already uses the slug "${newSlug}"`, 409);
  }
  const changes = slugChanged ? withPreviousSlug(input.changes, base, newSlug, true) : input.changes;
  const text = editYaml(input.force ? current : input.baseRaw, changes);
  try {
    validateSeries(parseSeries(text, name), `series/${name}.yml`);
  } catch (err) {
    throw err instanceof StudioError ? err : new StudioError((err as Error).message, 422);
  }

  // The posts to point at the new slug, rebuilt in memory first.
  const postEdits: { folder: string; file: string; text: string }[] = [];
  if (slugChanged && oldSlug) {
    for (const folder of await postsInSeries(contentDir, oldSlug)) {
      const postFile = postPath(contentDir, folder);
      const raw = await fs.readFile(postFile, "utf8");
      let body: string;
      try {
        body = splitPost(raw).body;
      } catch (err) {
        throw new StudioError(`Can't rename: posts/${folder}/post.md can't be read (${(err as Error).message}). Fix it first.`, 422);
      }
      postEdits.push({ folder, file: postFile, text: rebuildPost(raw, { series: newSlug }, body) });
    }
  }

  if (!slugChanged) {
    if (text !== current) await writeAtomic(file, text);
    return { hash: hashText(text), folder: name };
  }
  return withLock(async () => {
    if (text !== current) await writeAtomic(file, text);
    for (const edit of postEdits) await writeAtomic(edit.file, edit.text);
    const moves = renameTo ? [{ from: `series/${name}.yml`, to: `series/${renameTo}.yml` }] : [];
    const others = [...(renameTo ? [] : [`series/${name}.yml`]), ...postEdits.map((e) => `posts/${e.folder}/post.md`)];
    const rename = await moveAndCommit(contentDir, moves, others, `Rename series: ${oldSlug} → ${newSlug}`);
    return { hash: hashText(text), folder: renameTo ?? name, rename, posts: postEdits.map((e) => e.folder) };
  });
}

// Deletes series/<name>.yml and commits the deletion, but only when no post
// uses the series. The series stays on the site until the next publish.
export async function deleteSeriesFile(contentDir: string, name: string, expectedHash: string): Promise<{ commit: CommitOutcome }> {
  return withLock(async () => {
    const { hash, data } = await readSeriesFile(contentDir, name);
    if (hash !== expectedHash) throw new StudioError("This series changed on disk since you opened it. Reload it, then delete.", 409);
    const users = await postsInSeries(contentDir, String(data.slug ?? ""));
    if (users.length) {
      throw new StudioError(`These posts still belong to this series: ${users.join(", ")}. Move them to another series (or out of it) first.`, 409);
    }
    await fs.rm(seriesPath(contentDir, name));
    if (!(await isRepo(contentDir))) return { commit: { status: "not-a-repo" } };
    try {
      const r = await commitFiles(contentDir, [`series/${name}.yml`], `Delete series: ${data.slug ?? name}`);
      return { commit: r.committed ? { status: "committed", sha: r.sha!, files: [`series/${name}.yml`] } : { status: "nothing-to-commit" } };
    } catch (err) {
      return { commit: { status: "failed", message: (err as Error).message } };
    }
  });
}

export async function createSeries(contentDir: string, input: { title: string; slug: string }): Promise<{ name: string }> {
  const title = String(input.title ?? "").trim();
  const slug = String(input.slug ?? "").trim();
  if (!title) throw new StudioError("Title is required", 400);
  if (!FOLDER_RE.test(slug)) throw new StudioError("Slugs use lowercase letters, digits and hyphens only", 400);
  if ((await listSeriesFiles(contentDir)).some((s) => s.slug === slug)) {
    throw new StudioError(`Another series already uses the slug "${slug}"`, 409);
  }
  await fs.mkdir(path.join(contentDir, "series"), { recursive: true });
  try {
    await fs.writeFile(seriesPath(contentDir, slug), new Document({ slug, title }).toString(), { flag: "wx" });
  } catch {
    throw new StudioError(`A file named "${slug}.yml" already exists in series/`, 409);
  }
  return { name: slug };
}
