// Deletes a post's folder and commits the deletion to the content repo. A
// published post stays on the site until the next publish, which removes any
// post whose file is gone.
import fs from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter } from "@semipress/cli/lib";
import { StudioError } from "./errors";
import { commitFiles, isRepo } from "./git";
import { readPost } from "./posts";
import { withLock, type CommitOutcome } from "./publish-flow";

export async function deletePost(
  contentDir: string,
  folder: string,
  expectedHash: string,
): Promise<{ commit: CommitOutcome }> {
  return withLock(async () => {
    const { raw, hash } = await readPost(contentDir, folder); // validates the folder name
    if (hash !== expectedHash) {
      throw new StudioError("This post changed on disk since you opened it. Reload it, then delete.", 409);
    }

    // Only the slug is read, for the commit message; a post whose frontmatter
    // is broken can still be deleted.
    let data: Record<string, unknown> = {};
    try {
      ({ data } = parseFrontmatter(raw));
    } catch {
      data = {};
    }
    await fs.rm(path.join(contentDir, "posts", folder), { recursive: true });

    if (!(await isRepo(contentDir))) return { commit: { status: "not-a-repo" } };
    const slug = typeof data.slug === "string" && data.slug ? data.slug : folder;
    try {
      const r = await commitFiles(contentDir, [`posts/${folder}`], `Delete post: ${slug}`);
      return { commit: r.committed ? { status: "committed", sha: r.sha!, files: [`posts/${folder}`] } : { status: "nothing-to-commit" } };
    } catch (err) {
      return { commit: { status: "failed", message: (err as Error).message } };
    }
  });
}
