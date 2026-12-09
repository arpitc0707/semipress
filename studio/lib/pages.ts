// Pages: pages/<name>.md, a title, slug, description and Markdown body.
import fs from "node:fs/promises";
import path from "node:path";
import { Document } from "yaml";
import { parseFrontmatter, RESERVED_SLUGS, validatePage } from "@semipress/cli/lib";
import { StudioError } from "./errors";
import { FOLDER_RE, hashText } from "./posts";
import { saveMarkdownFile, withPreviousSlug, type MarkdownSaveInput } from "./save";
import { moveAndCommit } from "./rename";
import { withLock, type CommitOutcome } from "./publish-flow";
import { commitFiles, isRepo } from "./git";
import { addSiteLink, type LinkPlace } from "./site-file";

// The only way the Studio turns a request into a page path.
export function pagePath(contentDir: string, name: string): string {
  if (!FOLDER_RE.test(name)) throw new StudioError(`Invalid page name "${name}"`, 400);
  return path.join(contentDir, "pages", `${name}.md`);
}

export type PageSummary = { name: string; title: string; slug: string; description: string | null; error?: string };

export async function listPages(contentDir: string): Promise<PageSummary[]> {
  const dir = path.join(contentDir, "pages");
  const files = (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".md") && FOLDER_RE.test(f.slice(0, -3)));
  const pages = await Promise.all(
    files.map(async (file): Promise<PageSummary> => {
      const name = file.slice(0, -3);
      try {
        const { data } = parseFrontmatter(await fs.readFile(path.join(dir, file), "utf8"));
        return { name, title: String(data.title ?? name), slug: String(data.slug ?? ""), description: data.description ? String(data.description) : null };
      } catch (err) {
        return { name, title: name, slug: "", description: null, error: (err as Error).message };
      }
    }),
  );
  return pages.sort((a, b) => a.title.localeCompare(b.title));
}

export async function readPage(contentDir: string, name: string): Promise<{ raw: string; hash: string }> {
  const raw = await fs.readFile(pagePath(contentDir, name), "utf8").catch(() => {
    throw new StudioError(`Page "${name}" not found`, 404);
  });
  return { raw, hash: hashText(raw) };
}

// Saving a new slug renames pages/<old>.md to pages/<new>.md, records the old
// slug in previous_slugs (so the old address redirects once published) and
// commits the rename. `name` in the result is where the page now lives.
export async function savePage(
  contentDir: string,
  name: string,
  input: MarkdownSaveInput,
): Promise<{ hash: string; folder: string; rename?: CommitOutcome }> {
  let base: Record<string, unknown> = {};
  try {
    base = parseFrontmatter(input.baseRaw).data;
  } catch {
    base = {};
  }
  const next = input.changes.slug;
  const slugChanged = typeof next === "string" && FOLDER_RE.test(next) && !RESERVED_SLUGS.has(next) && next !== base.slug;
  const renameTo = slugChanged && next !== name ? (next as string) : null;
  if (renameTo && (await fs.stat(pagePath(contentDir, renameTo)).then(() => true, () => false))) {
    throw new StudioError(`A file named "${renameTo}.md" already exists in pages/, so this page can't be renamed to match its slug`, 422);
  }
  const changes = slugChanged ? withPreviousSlug(input.changes, base, next as string, true) : input.changes;
  const { hash } = await saveMarkdownFile(pagePath(contentDir, name), { ...input, changes }, {
    notFound: `Page "${name}" not found`,
    // Never write a page that publishing would reject.
    check: (text) => {
      try {
        validatePage(parseFrontmatter(text).data, `pages/${name}.md`);
      } catch (err) {
        throw new StudioError((err as Error).message, 422);
      }
    },
  });
  if (!renameTo) return { hash, folder: name };
  const rename = await withLock(() =>
    moveAndCommit(contentDir, [{ from: `pages/${name}.md`, to: `pages/${renameTo}.md` }], [], `Rename page: ${name} → ${renameTo}`),
  );
  return { hash, folder: renameTo, rename };
}

// Deletes pages/<name>.md and commits the deletion. The page stays on the
// site until the next publish, which removes it.
export async function deletePage(contentDir: string, name: string, expectedHash: string): Promise<{ commit: CommitOutcome }> {
  return withLock(async () => {
    const { hash } = await readPage(contentDir, name);
    if (hash !== expectedHash) throw new StudioError("This page changed on disk since you opened it. Reload it, then delete.", 409);
    await fs.rm(pagePath(contentDir, name));
    if (!(await isRepo(contentDir))) return { commit: { status: "not-a-repo" } };
    try {
      const r = await commitFiles(contentDir, [`pages/${name}.md`], `Delete page: ${name}`);
      return { commit: r.committed ? { status: "committed", sha: r.sha!, files: [`pages/${name}.md`] } : { status: "nothing-to-commit" } };
    } catch (err) {
      return { commit: { status: "failed", message: (err as Error).message } };
    }
  });
}

export type NewPage = { title: string; slug: string; link?: LinkPlace | "none" };

// Creates pages/<slug>.md and, if asked, adds a link to it in the nav or footer.
export async function createPage(contentDir: string, input: NewPage): Promise<{ name: string }> {
  const title = String(input.title ?? "").trim();
  const slug = String(input.slug ?? "").trim();
  if (!title) throw new StudioError("Title is required", 400);
  if (!FOLDER_RE.test(slug)) throw new StudioError("Slugs use lowercase letters, digits and hyphens only", 400);
  if (RESERVED_SLUGS.has(slug)) throw new StudioError(`"${slug}" is reserved and can't be used for a page`, 400);
  if ((await listPages(contentDir)).some((p) => p.slug === slug)) {
    throw new StudioError(`Another page already uses the slug "${slug}"`, 409);
  }
  const link = input.link ?? "none";
  if (link !== "none" && link !== "nav" && link !== "footer") throw new StudioError(`Unknown link place "${link}"`, 400);
  await fs.mkdir(path.join(contentDir, "pages"), { recursive: true });
  const frontmatter = new Document({ title, slug }).toString();
  try {
    await fs.writeFile(pagePath(contentDir, slug), `---\n${frontmatter}---\n\n`, { flag: "wx" });
  } catch {
    throw new StudioError(`A file named "${slug}.md" already exists in pages/`, 409);
  }
  if (link !== "none") {
    try {
      await addSiteLink(contentDir, link, { label: title, href: `/${slug}` });
    } catch (err) {
      throw new StudioError(`Created pages/${slug}.md, but couldn't add the link to site.yml: ${(err as Error).message}`, 422);
    }
  }
  return { name: slug };
}
