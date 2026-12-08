// Renames a post's folder to match its slug and commits the rename, the way
// Delete commits a deletion. Publishing then finds the post's database row by
// its slug and moves it to the new path, so the post keeps its id.
import fs from "node:fs/promises";
import path from "node:path";
import { StudioError } from "./errors";
import { commitFiles, git, isRepo } from "./git";
import { FOLDER_RE, postPath } from "./posts";
import { withLock, type CommitOutcome } from "./publish-flow";

async function exists(p: string): Promise<boolean> {
  return fs.stat(p).then(
    () => true,
    () => false,
  );
}

// Throws before anything is written when the new folder name is taken.
export async function assertCanRename(contentDir: string, from: string, to: string): Promise<void> {
  if (!FOLDER_RE.test(to)) throw new StudioError(`Can't rename the folder to "${to}": slugs use lowercase letters, digits and hyphens only`, 400);
  if (to !== from && (await exists(path.join(contentDir, "posts", to)))) {
    throw new StudioError(`A folder named "${to}" already exists in posts/, so this post's folder can't be renamed to match its slug`, 422);
  }
}

export async function renamePostFolder(
  contentDir: string,
  from: string,
  to: string,
): Promise<{ folder: string; commit: CommitOutcome }> {
  return withLock(async () => {
    await fs.access(postPath(contentDir, from)).catch(() => {
      throw new StudioError(`Post "${from}" not found`, 404);
    });
    await assertCanRename(contentDir, from, to);
    if (from === to) return { folder: to, commit: { status: "nothing-to-commit" } };
    await fs.rename(path.join(contentDir, "posts", from), path.join(contentDir, "posts", to));

    if (!(await isRepo(contentDir))) return { folder: to, commit: { status: "not-a-repo" } };
    // Stage the old path only if Git knows it; a post that was never
    // committed has nothing there to remove.
    const tracked = (await git(contentDir, ["ls-files", "--", `posts/${from}`])).stdout.trim() !== "";
    const files = [...(tracked ? [`posts/${from}`] : []), `posts/${to}`];
    try {
      const r = await commitFiles(contentDir, files, `Rename post: ${from} → ${to}`);
      return { folder: to, commit: r.committed ? { status: "committed", sha: r.sha!, files } : { status: "nothing-to-commit" } };
    } catch (err) {
      return { folder: to, commit: { status: "failed", message: (err as Error).message } };
    }
  });
}
