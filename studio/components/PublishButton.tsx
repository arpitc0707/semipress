"use client";

import { useState } from "react";
import { api, type ApiError } from "@/lib/client";
import { Tooltip } from "@/components/Tooltip";

type Item = { slug: string; action: string; sources: string[]; previousSlug?: string };
type Result = { series: Item[]; site: Item[]; posts: Item[]; pages: Item[]; summary: { synced: number; unchanged: number; wouldSync: number; removed: number; wouldRemove: number } };
type Commit = { status: "committed"; sha: string; files: string[] } | { status: "nothing-to-commit" } | { status: "not-a-repo" } | { status: "failed"; message: string };
type State =
  | { step: "closed" }
  | { step: "checking" }
  | { step: "review"; result: Result; fingerprint: string; stale?: boolean }
  | { step: "publishing"; count: number }
  | { step: "done"; result: Result; commit: Commit }
  | { step: "error"; message: string };

const GROUPS = [
  ["series", "Series"],
  ["site", "Site settings"],
  ["posts", "Posts"],
  ["pages", "Pages"],
] as const;

function livePath(group: (typeof GROUPS)[number][0], slug: string): string {
  if (group === "posts") return `/p/${slug}`;
  if (group === "series") return `/series/${slug}`;
  if (group === "pages") return `/${slug}`;
  return "site-wide";
}

function ItemList({ result, action }: { result: Result; action: string }) {
  return (
    <div className="space-y-3">
      {GROUPS.map(([key, label]) => {
        const items = result[key].filter((i) => i.action === action);
        if (!items.length) return null;
        return (
          <div key={key}>
            <h3 className="text-xs font-medium uppercase text-muted">{label}</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {items.map((i) => (
                <li key={i.slug}>
                  <span className="font-medium">{i.slug}</span> <span className="text-muted">{livePath(key, i.slug)}</span>
                  {i.previousSlug && (
                    <span className="block text-xs text-muted">
                      Renamed from {i.previousSlug}; {livePath(key, i.previousSlug)} will redirect to {livePath(key, i.slug)} once the post is
                      live
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function commitText(commit: Commit): string {
  switch (commit.status) {
    case "committed":
      return `Committed ${commit.files.length} file(s) to the content repo (${commit.sha.slice(0, 7)}). Not pushed yet: use Push to back them up to your remote (GitHub, for example). Pushing doesn't change the site.`;
    case "nothing-to-commit":
      return "Nothing new to commit.";
    case "not-a-repo":
      return "The content folder isn't a Git repository, so nothing was committed.";
    case "failed":
      return `Published, but the commit failed: ${commit.message}`;
  }
}

function publishLabel(s: Result["summary"]): string {
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  if (!s.wouldRemove) return `Publish ${n(s.wouldSync, "item")}`;
  if (!s.wouldSync) return `Remove ${n(s.wouldRemove, "post")}`;
  return `Publish ${n(s.wouldSync, "item")}, remove ${n(s.wouldRemove, "post")}`;
}

export function PublishButton({ beforePublish }: { beforePublish?: () => Promise<boolean> }) {
  const [state, setState] = useState<State>({ step: "closed" });

  async function start() {
    if (beforePublish && !(await beforePublish())) return;
    setState({ step: "checking" });
    try {
      const r = await api<{ result: Result; fingerprint: string }>("/api/publish", { method: "POST", body: JSON.stringify({ mode: "dry-run" }) });
      setState({ step: "review", ...r });
    } catch (err) {
      setState({ step: "error", message: (err as Error).message });
    }
  }

  async function confirm(fingerprint: string, count: number) {
    setState({ step: "publishing", count });
    try {
      const r = await api<{ result: Result; commit: Commit } | { stale: true; dryRun: Result; fingerprint: string }>("/api/publish", {
        method: "POST",
        body: JSON.stringify({ mode: "publish", fingerprint }),
      });
      if ("stale" in r) {
        setState({ step: "review", result: r.dryRun, fingerprint: r.fingerprint, stale: true });
      } else {
        setState({ step: "done", result: r.result, commit: r.commit });
        window.dispatchEvent(new Event("studio:git-changed"));
      }
    } catch (err) {
      const commit = ((err as ApiError).data as { error?: { commit?: Commit } } | undefined)?.error?.commit;
      const committed = commit?.status === "committed" ? ` Some items may already be live; their files were committed (${commit.sha.slice(0, 7)}).` : " Some items may already be live.";
      setState({
        step: "error",
        message: `Publishing stopped partway: ${(err as Error).message}.${committed} Fix the problem and publish again; items that already synced will show as unchanged.`,
      });
    }
  }

  const close = () => setState({ step: "closed" });

  return (
    <>
      <Tooltip text="Updates the live site: copies your saved files to the database the site reads from, then commits them in your content folder. Push afterwards to back them up.">
        <button onClick={start} className="rounded bg-accent px-4 py-1.5 text-sm font-medium text-white">
          Publish
        </button>
      </Tooltip>
      {state.step !== "closed" && (
        <div className="fixed inset-0 z-30 flex items-start justify-center bg-black/30 pt-24" role="dialog" aria-label="Publish">
          <div className="w-full max-w-lg space-y-4 rounded-lg bg-paper p-6 shadow-xl">
            <h2 className="font-serif text-xl font-semibold">Publish</h2>
            {(state.step === "checking" || state.step === "review") && (
              <p className="text-xs text-muted">
                Publishing copies your saved files to the database the live site reads from, then commits them in your content folder. Unsaved
                edits aren&apos;t included. Pushing is a separate step: it backs up your commits to your remote and doesn&apos;t change the site.
              </p>
            )}
            {state.step === "checking" && <p className="text-sm">Checking what changed…</p>}
            {state.step === "review" && state.stale && <p className="text-sm text-amber-800">Files changed since the last check, so here is the updated list.</p>}
            {state.step === "review" &&
              (state.result.summary.wouldSync + state.result.summary.wouldRemove === 0 ? (
                <p className="text-sm">Nothing to publish. Everything matches the live site.</p>
              ) : (
                <>
                  {state.result.summary.wouldSync > 0 && (
                    <>
                      <p className="text-sm">These will be published:</p>
                      <ItemList result={state.result} action="would-sync" />
                    </>
                  )}
                  {state.result.summary.wouldRemove > 0 && (
                    <>
                      <p className="text-sm font-medium text-red-800">Will be removed from the site</p>
                      <p className="text-xs text-muted">Their files are gone from your content folder. Their addresses will stop working.</p>
                      <ItemList result={state.result} action="would-remove" />
                    </>
                  )}
                  {state.result.summary.unchanged > 0 && <p className="text-xs text-muted">{state.result.summary.unchanged} unchanged</p>}
                </>
              ))}
            {state.step === "publishing" && (
              <p className="text-sm">Publishing {state.count} item(s)… Rendering diagrams can take a few seconds each.</p>
            )}
            {state.step === "done" && (
              <>
                <p className="text-sm font-medium">Published</p>
                <ItemList result={state.result} action="synced" />
                {state.result.summary.removed > 0 && (
                  <>
                    <p className="text-sm font-medium">Removed from the site</p>
                    <ItemList result={state.result} action="removed" />
                  </>
                )}
                <p className="text-sm">{commitText(state.commit)}</p>
                <p className="text-xs text-muted">The live site picks up these changes within about 5 minutes.</p>
              </>
            )}
            {state.step === "error" && (
              <p role="alert" className="text-sm text-red-700">
                {state.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={close} className="rounded px-4 py-2 text-sm">
                {state.step === "done" ? "Close" : "Cancel"}
              </button>
              {state.step === "review" && state.result.summary.wouldSync + state.result.summary.wouldRemove > 0 && (
                <button
                  onClick={() => confirm(state.fingerprint, state.result.summary.wouldSync + state.result.summary.wouldRemove)}
                  className="rounded bg-accent px-4 py-2 text-sm font-medium text-white"
                >
                  {publishLabel(state.result.summary)}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
