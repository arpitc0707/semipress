"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Tooltip } from "@/components/Tooltip";

import type { GitStatus as Status } from "@/lib/git";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function GitStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [pushing, setPushing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(() => {
    api<Status>("/api/git")
      .then((next) => {
        setStatus(next);
        setLoadError(null);
      })
      .catch((err: Error) => setLoadError(err.message)); // keep the last known status
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    window.addEventListener("studio:git-changed", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("studio:git-changed", refresh);
    };
  }, [refresh]);

  async function doPush() {
    setPushing(true);
    setMessage(null);
    try {
      await api("/api/git/push", { method: "POST" });
      setMessage("Pushed.");
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setPushing(false);
      refresh();
    }
  }

  if (!status) {
    return loadError ? (
      <span className="text-xs text-muted" title={loadError}>
        Git status unavailable
      </span>
    ) : null;
  }
  if (!status.repo) return <span className="text-xs text-muted">Content folder isn&apos;t a Git repository</span>;

  const canPush = status.unpushed !== null && status.unpushed > 0;
  const pushHelp = "Sends your commits to your remote (GitHub, for example) as a backup. It doesn't change the live site; Update site does that.";
  const pushTitle =
    status.unpushed === null ? `This branch has no remote branch to push to. ${pushHelp}` : status.unpushed === 0 ? `Nothing to push. ${pushHelp}` : pushHelp;

  // Compact: one Push button carrying the count; the full picture is in its tooltip.
  const summary = `${plural(status.changedFiles, "file")} not committed · ${
    status.unpushed === null ? "no remote branch" : `${plural(status.unpushed, "commit")} not pushed`
  }.`;
  return (
    <div className="flex items-center gap-2 text-xs text-muted">
      <Tooltip text={`${summary} ${pushTitle}`}>
        <button
          onClick={doPush}
          disabled={!canPush || pushing}
          aria-label={canPush ? `Push ${plural(status.unpushed!, "commit")}` : "Push"}
          className="inline-flex items-center gap-1.5 rounded-md border border-ink/15 px-2 py-0.5 text-ink hover:bg-ink/[0.04] disabled:pointer-events-none disabled:text-muted"
        >
          {pushing ? "Pushing…" : "Push"}
          {canPush && !pushing && <span className="rounded-full bg-ink/[0.08] px-1.5 text-[11px] font-medium tabular-nums">{status.unpushed}</span>}
        </button>
      </Tooltip>
      {message && (
        <span role="status" className="max-w-xs truncate" title={message}>
          {message}
        </span>
      )}
    </div>
  );
}
