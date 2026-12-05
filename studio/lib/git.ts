// Git for the content folder. The Studio commits after a publish and pushes
// when asked. It never pulls, merges or force-pushes.
import { execFile } from "node:child_process";
import { StudioError } from "./errors";

export class GitError extends StudioError {
  constructor(message: string) {
    super(message, 502);
  }
}

const AUTH_FAILURE = /could not read Username|Authentication failed|Permission denied \(publickey\)|terminal prompts disabled/i;

// Never lets git wait on a credential prompt: the Studio has no terminal.
export function git(
  cwd: string,
  args: string[],
  options: { timeoutMs?: number } = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      {
        cwd,
        maxBuffer: 10 * 1024 * 1024,
        timeout: options.timeoutMs,
        // No HTTPS credential prompts. SSH settings (core.sshCommand) are left
        // alone; a passphrase prompt is bounded by the push timeout instead.
        // GIT_LITERAL_PATHSPECS: file arguments are paths, never patterns.
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_LITERAL_PATHSPECS: "1" },
      },
      (err, stdout, stderr) => {
        if (!err) return resolve({ stdout, stderr });
        if ((err as { killed?: boolean }).killed) {
          return reject(new GitError("Git took too long and was stopped. Check your connection and try again."));
        }
        const text = (stderr || err.message).trim();
        if (AUTH_FAILURE.test(text)) {
          return reject(
            new GitError("Git couldn't sign in to the remote. Push once from a terminal to set up your credentials, then try again."),
          );
        }
        reject(new GitError(text));
      },
    );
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
  const { stdout: porcelain } = await git(cwd, ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all", "--", "."]);
  // Empty when HEAD is detached; works in a repo with no commits.
  const { stdout: branch } = await git(cwd, ["branch", "--show-current"]);
  let unpushed: number | null = null;
  try {
    unpushed = Number((await git(cwd, ["rev-list", "--count", "@{u}..HEAD"])).stdout.trim());
  } catch {
    unpushed = null; // no upstream branch
  }
  return { repo: true, changedFiles: porcelain.split("\n").filter(Boolean).length, unpushed, branch: branch.trim() || "(detached)" };
}

// Commits exactly `files` (paths relative to cwd). The pathspec on
// `git commit` keeps anything else the author staged out of this commit.
export async function commitFiles(cwd: string, files: string[], message: string): Promise<{ committed: boolean; sha?: string }> {
  if (files.length === 0) return { committed: false };
  const { stdout } = await git(cwd, ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all", "--", ...files]);
  if (!stdout.trim()) return { committed: false };
  await git(cwd, ["add", "--", ...files]);
  await git(cwd, ["commit", "-q", "-m", message, "--", ...files]);
  const { stdout: sha } = await git(cwd, ["rev-parse", "HEAD"]);
  return { committed: true, sha: sha.trim() };
}

export async function push(cwd: string): Promise<void> {
  try {
    await git(cwd, ["push"], { timeoutMs: 60_000 });
  } catch (err) {
    const message = (err as Error).message;
    if (/fetch first|non-fast-forward/i.test(message)) {
      throw new GitError("The remote has changes you don't have; pull first (git pull), then push again.");
    }
    if (/no upstream|has no upstream/i.test(message)) {
      throw new GitError("This branch has no remote branch to push to.");
    }
    throw err;
  }
}
