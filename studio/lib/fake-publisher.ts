// Used only by the e2e tests (STUDIO_FAKE_PUBLISH=1): never touches a database.
// It remembers which slugs it "published" in this server process, so a post
// whose file is later deleted shows as would-remove, like the real publisher.
import fs from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter, summarize, walkContent, type PublishItem } from "@semipress/cli/lib";
import type { Publisher } from "./publish-flow";

// source path -> slug. Kept on globalThis: the dev server can load this
// module more than once, and the memory must outlive a single request.
const store = globalThis as { __semipressFakePublished?: Map<string, string> };
const published = (store.__semipressFakePublished ??= new Map<string, string>());

export const fakePublish: Publisher = async (contentDir, { dryRun, onItem }) => {
  const { posts } = await walkContent(contentDir);
  const items: PublishItem[] = [];
  const seen = new Set<string>();
  for (const file of posts) {
    const source = path.relative(contentDir, file);
    const { data } = parseFrontmatter(await fs.readFile(file, "utf8"));
    const slug = String(data.slug ?? path.basename(path.dirname(file)));
    const previous = Array.isArray(data.previous_slugs) ? data.previous_slugs.map(String) : [];
    // Matched by file, then by slug, then by previous_slugs, as the real publisher does.
    const matched = published.has(source)
      ? source
      : ([...published].find(([, s]) => s === slug) ?? [...published].find(([, s]) => previous.includes(s)))?.[0];
    const previousSlug = matched && published.get(matched) !== slug ? published.get(matched) : undefined;
    if (matched) seen.add(matched);
    items.push({ slug, action: dryRun ? "would-sync" : "synced", sources: [source], ...(previousSlug ? { previousSlug } : {}) });
    if (!dryRun) {
      if (matched) published.delete(matched);
      published.set(source, slug);
      seen.add(source);
    }
  }
  for (const [source, slug] of [...published]) {
    if (seen.has(source)) continue;
    items.push({ slug, action: dryRun ? "would-remove" : "removed", sources: [] });
    if (!dryRun) published.delete(source);
  }
  if (!dryRun) for (const item of items) onItem?.("post", item);
  return { series: [], site: [], extensions: [], posts: items, pages: [], warnings: [], summary: summarize(items) };
};
