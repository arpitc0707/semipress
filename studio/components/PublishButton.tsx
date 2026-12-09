"use client";

import { useState, type ReactNode } from "react";
import { Modal } from "@/components/Modal";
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

const GROUP_NOUN: Record<(typeof GROUPS)[number][0], string> = { series: "Series", site: "Site", posts: "Post", pages: "Page" };

function ItemList({ result, action, tone = "neutral" }: { result: Result; action: string; tone?: "neutral" | "remove" }) {
  const items = GROUPS.flatMap(([key]) => result[key].filter((i) => i.action === action).map((item) => ({ key, item })));
  if (!items.length) return null;
  const border = tone === "remove" ? "border-red-200" : "border-ink/10";
  return (
    <ul className={`divide-y rounded-lg border ${border} ${tone === "remove" ? "divide-red-100 bg-red-50/40" : "divide-neutral-200 bg-white"}`}>
      {items.map(({ key, item }) => (
        <li key={`${key}:${item.slug}`} className="flex items-start gap-3 px-4 py-2.5">
          <span className="mt-0.5 w-12 shrink-0 text-[11px] font-medium uppercase tracking-wide text-muted">{GROUP_NOUN[key]}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-medium">{key === "site" ? "Site settings" : item.slug}</span>
              <span className="font-mono text-xs text-muted">{livePath(key, item.slug)}</span>
            </div>
            {item.previousSlug && (
              <p className="mt-0.5 text-xs text-muted">
                Renamed from {item.previousSlug}; {livePath(key, item.previousSlug)} will redirect to {livePath(key, item.slug)} once the post is live
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {note && <p className="text-xs text-muted">{note}</p>}
      {children}
    </section>
  );
}

function Chip({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "remove" }) {
  const colours = { neutral: "bg-ink/[0.04] text-muted", accent: "bg-accent/10 text-accent", remove: "bg-red-50 text-red-800" }[tone];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${colours}`}>{children}</span>;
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
      return `The site was updated, but the commit failed: ${commit.message}`;
  }
}

function publishLabel(s: Result["summary"]): string {
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  if (!s.wouldRemove) return `Update ${n(s.wouldSync, "item")}`;
  if (!s.wouldSync) return `Remove ${n(s.wouldRemove, "post")}`;
  return `Update ${n(s.wouldSync, "item")}, remove ${n(s.wouldRemove, "post")}`;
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
        message: `Updating the site stopped partway: ${(err as Error).message}.${committed} Fix the problem and choose Update site again; items that already went through will show as unchanged.`,
      });
    }
  }

  const close = () => setState({ step: "closed" });

  return (
    <>
      <Tooltip text="Sends every saved change, not just this page: posts, pages, series and site settings. It copies your saved files to the database the site reads from, then commits them in your content folder. A post shows on the site only when its Status is Published. Push afterwards to back them up.">
        <button onClick={start} className="rounded-md bg-accent px-3.5 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-accent/90">
          Update site
        </button>
      </Tooltip>
      {state.step !== "closed" && (
        <Modal label="Update site" onClose={state.step === "publishing" ? undefined : close} width="max-w-2xl">
          <div className="flex items-center justify-between border-b border-ink/10 px-6 py-4">
            <h2 className="text-lg font-semibold tracking-tight">{state.step === "done" ? "Site updated" : "Update site"}</h2>
            {state.step === "review" && (
              <div className="flex flex-wrap gap-2">
                {state.result.summary.wouldSync > 0 && <Chip tone="accent">{state.result.summary.wouldSync} to update</Chip>}
                {state.result.summary.wouldRemove > 0 && <Chip tone="remove">{state.result.summary.wouldRemove} to remove</Chip>}
                {state.result.summary.unchanged > 0 && <Chip>{state.result.summary.unchanged} unchanged</Chip>}
              </div>
            )}
          </div>

          <div className="max-h-[60vh] space-y-6 overflow-y-auto px-6 py-5">
            {(state.step === "checking" || state.step === "review") && (
              <div className="grid gap-3 rounded-lg bg-ink/[0.04] p-4 text-xs leading-relaxed text-muted sm:grid-cols-2">
                <p>
                  <span className="block font-semibold text-ink">Update site</span>
                  Sends every saved change in your content folder to the live site, then commits those files. Unsaved edits aren&apos;t included. Drafts are sent but stay hidden until their Status is Published.
                </p>
                <p>
                  <span className="block font-semibold text-ink">Push (separate)</span>
                  Backs up your commits to your remote, such as GitHub. It doesn&apos;t change the site.
                </p>
              </div>
            )}
            {state.step === "checking" && <p className="text-sm text-muted">Checking what changed…</p>}
            {state.step === "review" && state.stale && (
              <p className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900">Files changed since the last check, so here is the updated list.</p>
            )}
            {state.step === "review" &&
              (state.result.summary.wouldSync + state.result.summary.wouldRemove === 0 ? (
                <p className="text-sm">Nothing to update. Everything matches the live site.</p>
              ) : (
                <>
                  {state.result.summary.wouldSync > 0 && (
                    <Section title="Changes to send">
                      <ItemList result={state.result} action="would-sync" />
                    </Section>
                  )}
                  {state.result.summary.wouldRemove > 0 && (
                    <Section title="Will be removed from the site" note="Their files are gone from your content folder. Their addresses will stop working.">
                      <ItemList result={state.result} action="would-remove" tone="remove" />
                    </Section>
                  )}
                </>
              ))}
            {state.step === "publishing" && (
              <p className="text-sm">Updating the site with {state.count} item(s)… Rendering diagrams can take a few seconds each.</p>
            )}
            {state.step === "done" && (
              <>
                {state.result.summary.synced > 0 && (
                  <Section title="Now live">
                    <ItemList result={state.result} action="synced" />
                  </Section>
                )}
                {state.result.summary.removed > 0 && (
                  <Section title="Removed from the site">
                    <ItemList result={state.result} action="removed" tone="remove" />
                  </Section>
                )}
                <div className="space-y-1 rounded-lg bg-ink/[0.04] p-4 text-sm">
                  <p>{commitText(state.commit)}</p>
                  <p className="text-xs text-muted">The live site picks up these changes within about 5 minutes.</p>
                </div>
              </>
            )}
            {state.step === "error" && (
              <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
                {state.message}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-ink/10 px-6 py-4">
            <button onClick={close} disabled={state.step === "publishing"} className="rounded-md px-4 py-2 text-sm text-ink/80 hover:bg-ink/[0.06] disabled:opacity-50">
              {state.step === "done" ? "Close" : "Cancel"}
            </button>
            {state.step === "review" && state.result.summary.wouldSync + state.result.summary.wouldRemove > 0 && (
              <button
                onClick={() => confirm(state.fingerprint, state.result.summary.wouldSync + state.result.summary.wouldRemove)}
                className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-accent/90"
              >
                {publishLabel(state.result.summary)}
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
