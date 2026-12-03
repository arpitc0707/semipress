// cli/src/walk-content.ts
import fs from "node:fs/promises";
import path from "node:path";

async function listFiles(dir: string, ext: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return [];
  }
  return entries.filter((f) => f.endsWith(ext)).map((f) => path.join(dir, f));
}

export async function walkContent(contentDir: string) {
  const postsDir = path.join(contentDir, "posts");
  let postFolders: string[] = [];
  try {
    postFolders = await fs.readdir(postsDir);
  } catch {
    postFolders = [];
  }
  const posts: string[] = [];
  for (const folder of postFolders) {
    const postFile = path.join(postsDir, folder, "post.md");
    if (await fs.stat(postFile).catch(() => null)) posts.push(postFile);
  }

  const pages = await listFiles(path.join(contentDir, "pages"), ".md");
  const series = await listFiles(path.join(contentDir, "series"), ".yml");

  const siteYmlPath = path.join(contentDir, "site.yml");
  const siteYml = (await fs.stat(siteYmlPath).catch(() => null)) ? siteYmlPath : null;

  return { posts, pages, series, siteYml };
}
