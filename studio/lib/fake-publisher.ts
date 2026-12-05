// Used only by the e2e tests (STUDIO_FAKE_PUBLISH=1): never touches a database.
import path from "node:path";
import { summarize, walkContent } from "@semipress/cli/lib";
import type { Publisher } from "./publish-flow";

export const fakePublish: Publisher = async (contentDir, { dryRun, onItem }) => {
  const { posts } = await walkContent(contentDir);
  const items = posts.map((file) => ({
    slug: path.basename(path.dirname(file)),
    action: dryRun ? ("would-sync" as const) : ("synced" as const),
    sources: [path.relative(contentDir, file)],
  }));
  if (!dryRun) for (const item of items) onItem?.("post", item);
  return { series: [], site: [], posts: items, pages: [], summary: summarize(items) };
};
