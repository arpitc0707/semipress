// Git for the content folder. The Studio commits after a publish and pushes
// when asked. It never pulls, merges or force-pushes.
import { execFile } from "node:child_process";
import { StudioError } from "./errors";

export class GitError extends StudioError {
  constructor(message: string) {
    super(message, 502);
  }
}

export function git(cwd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile("git", args, { cwd, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new GitError((stderr || err.message).trim()));
      else resolve({ stdout, stderr });
    });
  });
}

export async function isRepo(cwd: string): Promise<boolean> {
  try {
    return (await git(cwd, ["rev-parse", "--is-inside-work-tree"])).stdout.trim() === "true";
  } catch {
    return false;
  }
}

export type GitStatus = { repo: false } | { repo: true; changedFiles: number; unpushed: number | null; branch: string };

export async function getStatus(cwd: string): Promise<GitStatus> {
  if (!(await isRepo(cwd))) return { repo: false };
  const { stdout: porcelain } = await git(cwd, ["status", "--porcelain", "--untracked-files=all", "--", "."]);
  const { stdout: branch } = await git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]);
  let unpushed: number | null = null;
  try {
    unpushed = Number((await git(cwd, ["rev-list", "--count", "@{u}..HEAD"])).stdout.trim());
  } catch {
    unpushed = null; // no upstream branch
  }
  return { repo: true, changedFiles: porcelain.split("\n").filter(Boolean).length, unpushed, branch: branch.trim() };
}

// Commits exactly `files` (paths relative to cwd). The pathspec on
// `git commit` keeps anything else the author staged out of this commit.
export async function commitFiles(cwd: string, files: string[], message: string): Promise<{ committed: boolean; sha?: string }> {
  if (files.length === 0) return { committed: false };
  const { stdout } = await git(cwd, ["status", "--porcelain", "--untracked-files=all", "--", ...files]);
  if (!stdout.trim()) return { committed: false };
  await git(cwd, ["add", "--", ...files]);
  await git(cwd, ["commit", "-q", "-m", message, "--", ...files]);
  const { stdout: sha } = await git(cwd, ["rev-parse", "HEAD"]);
  return { committed: true, sha: sha.trim() };
}

export async function push(cwd: string): Promise<void> {
  try {
    await git(cwd, ["push"]);
  } catch (err) {
    const message = (err as Error).message;
    if (/rejected|fetch first|non-fast-forward/i.test(message)) {
      throw new GitError("The remote has changes you don't have; pull first (git pull), then push again.");
    }
    if (/no upstream|has no upstream/i.test(message)) {
      throw new GitError("This branch has no remote branch to push to.");
    }
    throw err;
  }
}
