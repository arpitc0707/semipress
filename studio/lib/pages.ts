// Pages: pages/<name>.md, a title, slug, description and Markdown body.
import fs from "node:fs/promises";
import path from "node:path";
import { Document } from "yaml";
import { parseFrontmatter, RESERVED_SLUGS, validatePage } from "@semipress/cli/lib";
import { StudioError } from "./errors";
import { FOLDER_RE, hashText } from "./posts";
import { saveMarkdownFile, type MarkdownSaveInput } from "./save";
import { addSiteLink, type LinkPlace } from "./site-file";

// The only way the Studio turns a request into a page path.
export function pagePath(contentDir: string, name: string): string {
  if (!FOLDER_RE.test(name)) throw new StudioError(`Invalid page name "${name}"`, 400);
  return path.join(contentDir, "pages", `${name}.md`);
}

export type PageSummary = { name: string; title: string; slug: string; error?: string };

export async function listPages(contentDir: string): Promise<PageSummary[]> {
  const dir = path.join(contentDir, "pages");
  const files = (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".md") && FOLDER_RE.test(f.slice(0, -3)));
  const pages = await Promise.all(
    files.map(async (file): Promise<PageSummary> => {
      const name = file.slice(0, -3);
      try {
        const { data } = parseFrontmatter(await fs.readFile(path.join(dir, file), "utf8"));
        return { name, title: String(data.title ?? name), slug: String(data.slug ?? "") };
      } catch (err) {
        return { name, title: name, slug: "", error: (err as Error).message };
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

export async function savePage(contentDir: string, name: string, input: MarkdownSaveInput): Promise<{ hash: string }> {
  return saveMarkdownFile(pagePath(contentDir, name), input, {
    notFound: `Page "${name}" not found`,
    // Never write a page that publishing would reject.
    check: (next) => {
      try {
        validatePage(parseFrontmatter(next).data, `pages/${name}.md`);
      } catch (err) {
        throw new StudioError((err as Error).message, 422);
      }
    },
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
