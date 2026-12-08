import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { Document } from "yaml";
import { parseFrontmatter, walkContent, RESERVED_SLUGS } from "@semipress/cli/lib";
import { StudioError } from "./errors";

export const FOLDER_RE = /^[a-z0-9-]+$/;

export function assertFolderName(folder: string): void {
  if (!FOLDER_RE.test(folder)) throw new StudioError(`Invalid post folder "${folder}"`, 400);
}

// The only way the Studio turns a request into a file path.
export function postPath(contentDir: string, folder: string): string {
  assertFolderName(folder);
  return path.join(contentDir, "posts", folder, "post.md");
}

export function hashText(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export type PostSummary = {
  folder: string;
  title: string;
  slug: string;
  status: string;
  series: string | null;
  seriesOrder: number | null;
  updatedAt: string;
  error?: string;
};

export async function listPosts(contentDir: string): Promise<PostSummary[]> {
  const { posts } = await walkContent(contentDir);
  const items = await Promise.all(
    posts.map(async (file): Promise<PostSummary> => {
      const folder = path.basename(path.dirname(file));
      const [raw, stat] = await Promise.all([fs.readFile(file, "utf8"), fs.stat(file)]);
      const updatedAt = stat.mtime.toISOString();
      try {
        const { data } = parseFrontmatter(raw);
        return {
          folder,
          title: String(data.title ?? folder),
          slug: String(data.slug ?? ""),
          status: String(data.status ?? "draft"),
          series: data.series ? String(data.series) : null,
          seriesOrder: data.series && Number.isFinite(Number(data.series_order)) ? Number(data.series_order) : null,
          updatedAt,
        };
      } catch (err) {
        return { folder, title: folder, slug: "", status: "invalid", series: null, seriesOrder: null, updatedAt, error: (err as Error).message };
      }
    }),
  );
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function readPost(contentDir: string, folder: string): Promise<{ raw: string; hash: string }> {
  const raw = await fs.readFile(postPath(contentDir, folder), "utf8").catch(() => {
    throw new StudioError(`Post "${folder}" not found`, 404);
  });
  return { raw, hash: hashText(raw) };
}

export async function createPost(contentDir: string, input: { title: string; slug: string }): Promise<{ folder: string }> {
  const title = String(input.title ?? "").trim();
  const slug = String(input.slug ?? "").trim();
  if (!title) throw new StudioError("Title is required", 400);
  if (!FOLDER_RE.test(slug)) throw new StudioError("Slugs use lowercase letters, digits and hyphens only", 400);
  if (RESERVED_SLUGS.has(slug)) throw new StudioError(`"${slug}" is reserved and can't be used for a post`, 400);
  if ((await listPosts(contentDir)).some((p) => p.slug === slug)) {
    throw new StudioError(`Another post already uses the slug "${slug}"`, 409);
  }
  await fs.mkdir(path.join(contentDir, "posts"), { recursive: true });
  const dir = path.join(contentDir, "posts", slug);
  try {
    await fs.mkdir(dir);
  } catch {
    throw new StudioError(`A folder named "${slug}" already exists in posts/`, 409);
  }
  const frontmatter = new Document({ title, slug, status: "draft" }).toString();
  await fs.writeFile(path.join(dir, "post.md"), `---\n${frontmatter}---\n\n`, { flag: "wx" });
  return { folder: slug };
}
