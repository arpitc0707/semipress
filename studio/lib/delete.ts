// Deletes a post's folder and commits the deletion to the content repo.
// Publishing never removes a post from the site, so a published or scheduled
// post must be set to draft and published first; otherwise it would stay live
// with no file left to manage it.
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

    let data: Record<string, unknown>;
    try {
      ({ data } = parseFrontmatter(raw));
    } catch {
      throw new StudioError(
        "The Studio can't read this post's frontmatter, so it can't check whether the post is live. Fix the frontmatter first.",
        422,
      );
    }
    const status = String(data.status ?? "draft");
    if (status === "published" || status === "scheduled") {
      throw new StudioError(
        `This post is ${status}. Publishing never removes posts from the site, so set Status to draft, save and publish first, then delete it.`,
        409,
      );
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
