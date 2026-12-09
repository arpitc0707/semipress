"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { Tooltip } from "@/components/Tooltip";
import { Modal } from "@/components/Modal";

type Commit = { status: "committed"; sha: string } | { status: "nothing-to-commit" } | { status: "not-a-repo" } | { status: "failed"; message: string };
type State = { step: "closed" } | { step: "confirm" } | { step: "deleting" } | { step: "error"; message: string } | { step: "commit-failed"; message: string };

// `savedStatus` is the status in the file on disk, not the unsaved form. A
// published post can be deleted too: the next publish removes it from the site.
export function DeletePostButton({
  kind = "post",
  folder,
  title,
  hash,
  savedStatus,
  dirty,
}: {
  kind?: "post" | "page";
  folder: string;
  title: string;
  hash: string;
  savedStatus: string;
  dirty: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>({ step: "closed" });
  // Pages have no status: once published, a page is live.
  const live = kind === "page" || savedStatus === "published" || savedStatus === "scheduled";
  const file = kind === "post" ? `posts/${folder}/` : `pages/${folder}.md`;
  const back = kind === "post" ? "/" : "/pages";

  async function confirmDelete() {
    setState({ step: "deleting" });
    try {
      const { commit } = await api<{ commit: Commit }>(`/api/${kind}s/${folder}`, { method: "DELETE", body: JSON.stringify({ hash }) });
      window.dispatchEvent(new Event("studio:git-changed"));
      if (commit.status === "failed") setState({ step: "commit-failed", message: commit.message });
      else router.push(back);
    } catch (err) {
      setState({ step: "error", message: (err as Error).message });
    }
  }

  const close = () => setState({ step: "closed" });

  return (
    <>
      <Tooltip text={`Delete this ${kind}. You'll be asked to confirm.`}>
        <button
          onClick={() => setState({ step: "confirm" })}
          aria-label="Delete"
          className="inline-flex shrink-0 items-center rounded-md p-1.5 text-ink/60 transition-colors hover:bg-red-50 hover:text-red-700"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="h-4 w-4">
            <path d="M3.5 5.5h13M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5.5 5.5l.7 10a1.5 1.5 0 0 0 1.5 1.4h4.6a1.5 1.5 0 0 0 1.5-1.4l.7-10M8.5 9v5M11.5 9v5" />
          </svg>
        </button>
      </Tooltip>
      {state.step !== "closed" && (
        <Modal
          label={`Delete ${kind}`}
          // Escape does nothing mid-delete; once the file is gone, it goes back to the list.
          onClose={state.step === "deleting" ? undefined : state.step === "commit-failed" ? () => router.push(back) : close}
        >
          <div className="space-y-4 p-6">
            <h2 className="text-lg font-semibold tracking-tight">Delete “{title}”?</h2>
            {state.step === "confirm" && (
              <div className="space-y-2 text-sm">
                <p>
                  This deletes <code>{file}</code>
                  {kind === "post" ? " and everything in it" : ""}, then commits the deletion to your content repo. You can restore it
                  from Git history.
                </p>
                {live ? (
                  <p className="text-amber-800">
                    {kind === "post" ? `This post is ${savedStatus}.` : "If this page is on the site,"} It stays on the site until you
                    next choose Update site, which removes it, and its old addresses stop working.
                  </p>
                ) : (
                  <p className="text-muted">
                    A draft that was never committed can&apos;t be restored. If an earlier version of this {kind} is on the site, the
                    next Update site removes it.
                  </p>
                )}
                {dirty && <p className="text-amber-800">Your unsaved changes will be lost.</p>}
              </div>
            )}
            {state.step === "deleting" && <p className="text-sm">Deleting…</p>}
            {state.step === "error" && (
              <p role="alert" className="text-sm text-red-700">
                {state.message}
              </p>
            )}
            {state.step === "commit-failed" && (
              <p role="alert" className="text-sm text-red-700">
                The post was deleted, but committing the deletion failed: {state.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              {state.step === "commit-failed" ? (
                <button onClick={() => router.push(back)} className="rounded-md px-4 py-2 text-sm text-ink/80 hover:bg-ink/[0.06]">
                  Back to {kind}s
                </button>
              ) : (
                <button onClick={close} disabled={state.step === "deleting"} className="rounded-md px-4 py-2 text-sm text-ink/80 hover:bg-ink/[0.06]">
                  Cancel
                </button>
              )}
              {state.step === "confirm" && (
                <button onClick={confirmDelete} className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-red-800">
                  Delete {kind}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
