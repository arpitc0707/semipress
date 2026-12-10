// Dry run → review → publish → commit. One publish at a time; a content
// change between the dry run and the confirm forces a fresh dry run.
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { publishContent, type PublishItem, type PublishKind, type PublishResult } from "@semipress/cli/lib";
import { commitFiles, isRepo } from "./git";
import { StudioError } from "./errors";

export type Publisher = (
  contentDir: string,
  opts: { dryRun: boolean; onItem?: (kind: PublishKind, item: PublishItem) => void },
) => Promise<PublishResult>;

// A real publish failed after some items had already synced. Those items are
// live, so their files were committed anyway; `commit` says what happened.
export class PartialPublishError extends StudioError {
  constructor(original: Error, readonly commit: CommitOutcome) {
    super(original.message, 500);
  }
}

export type CommitOutcome =
  | { status: "committed"; sha: string; files: string[] }
  | { status: "nothing-to-commit" }
  | { status: "not-a-repo" }
  | { status: "failed"; message: string };

const SKIP = new Set([".git", "node_modules", "drafts"]);

export async function fingerprintContent(dir: string): Promise<string> {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  const lines: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const full = path.join(entry.parentPath, entry.name);
    const rel = path.relative(dir, full);
    if (SKIP.has(rel.split(path.sep)[0])) continue;
    const stat = await fs.stat(full);
    lines.push(`${rel}:${stat.size}:${stat.mtimeMs}`);
  }
  return createHash("sha256").update(lines.sort().join("\n")).digest("hex");
}

export function syncedItems(result: PublishResult): PublishItem[] {
  return [...result.series, ...result.site, ...result.extensions, ...result.posts, ...result.pages].filter((i) => i.action === "synced");
}

export function commitMessage(items: PublishItem[]): string {
  return `Publish: ${items.map((i) => i.slug).join(", ")}`;
}

async function commitItems(contentDir: string, items: PublishItem[]): Promise<CommitOutcome> {
  if (items.length === 0) return { status: "nothing-to-commit" };
  if (!(await isRepo(contentDir))) return { status: "not-a-repo" };
  const files = [...new Set(items.flatMap((i) => i.sources))];
  try {
    const r = await commitFiles(contentDir, files, commitMessage(items));
    return r.committed ? { status: "committed", sha: r.sha!, files } : { status: "nothing-to-commit" };
  } catch (err) {
    return { status: "failed", message: (err as Error).message };
  }
}

// On globalThis so Next dev's duplicated modules still share one lock.
const lock = globalThis as unknown as { __semipressPublishBusy?: boolean };

// Also used by Delete, so a post can't vanish mid-publish.
export async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  if (lock.__semipressPublishBusy) throw new StudioError("A publish is already running", 409);
  lock.__semipressPublishBusy = true;
  try {
    return await fn();
  } finally {
    lock.__semipressPublishBusy = false;
  }
}

const commitPublished = (contentDir: string, result: PublishResult) => commitItems(contentDir, syncedItems(result));

export function createPublishFlow(contentDir: string, publisher: Publisher = publishContent) {
  return {
    dryRun: () =>
      withLock(async () => ({
        result: await publisher(contentDir, { dryRun: true }),
        fingerprint: await fingerprintContent(contentDir),
      })),
    publish: (expectedFingerprint: string) =>
      withLock(async (): Promise<{ result: PublishResult; commit: CommitOutcome } | { stale: true; dryRun: PublishResult; fingerprint: string }> => {
        if ((await fingerprintContent(contentDir)) !== expectedFingerprint) {
          const dryRun = await publisher(contentDir, { dryRun: true });
          return { stale: true, dryRun, fingerprint: await fingerprintContent(contentDir) };
        }
        const synced: PublishItem[] = [];
        let result: PublishResult;
        try {
          result = await publisher(contentDir, { dryRun: false, onItem: (_kind, item) => item.action === "synced" && synced.push(item) });
        } catch (err) {
          if (synced.length === 0) throw err;
          const commit = await commitItems(contentDir, synced);
          throw new PartialPublishError(err instanceof Error ? err : new Error(String(err)), commit);
        }
        return { result, commit: await commitPublished(contentDir, result) };
      }),
  };
}
