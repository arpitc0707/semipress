// Series: series/<name>.yml with slug, title and blurb.
import fs from "node:fs/promises";
import path from "node:path";
import { Document, parseDocument } from "yaml";
import { validateSeries } from "@semipress/cli/lib";
import { StudioError } from "./errors";
import { FOLDER_RE, hashText, listPosts } from "./posts";
import { editYaml } from "./frontmatter-edit";
import { writeAtomic } from "./save";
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

export type SeriesSummary = { name: string; slug: string; title: string; posts: number; error?: string };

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
        return { name, slug, title: String(data.title ?? name), posts: posts.filter((p) => p.series === slug).length };
      } catch (err) {
        return { name, slug: "", title: name, posts: 0, error: (err as Error).message };
      }
    }),
  );
  return items.sort((a, b) => a.title.localeCompare(b.title));
}

export async function readSeriesFile(contentDir: string, name: string) {
  const raw = await fs.readFile(seriesPath(contentDir, name), "utf8").catch(() => {
    throw new StudioError(`Series "${name}" not found`, 404);
  });
  return { raw, hash: hashText(raw), data: parseSeries(raw, name) };
}

// Saves title and blurb (the slug is fixed once created), rewriting only the
// changed lines.
export async function saveSeriesFile(
  contentDir: string,
  name: string,
  input: { baseRaw: string; changes: FrontmatterChanges; force?: boolean },
): Promise<{ hash: string }> {
  if ("slug" in input.changes) throw new StudioError("A series slug can't change: posts point at it", 400);
  const file = seriesPath(contentDir, name);
  const current = await fs.readFile(file, "utf8").catch(() => {
    throw new StudioError(`Series "${name}" not found`, 404);
  });
  if (!input.force && hashText(current) !== hashText(input.baseRaw)) {
    throw new StudioError("This file changed outside the Studio", 409);
  }
  const next = editYaml(input.force ? current : input.baseRaw, input.changes);
  try {
    validateSeries(parseSeries(next, name), `series/${name}.yml`);
  } catch (err) {
    throw err instanceof StudioError ? err : new StudioError((err as Error).message, 422);
  }
  if (next !== current) await writeAtomic(file, next);
  return { hash: hashText(next) };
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
