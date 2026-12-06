"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

type Commit = { status: "committed"; sha: string } | { status: "nothing-to-commit" } | { status: "not-a-repo" } | { status: "failed"; message: string };
type State = { step: "closed" } | { step: "confirm" } | { step: "deleting" } | { step: "error"; message: string } | { step: "commit-failed"; message: string };

// `savedStatus` is the status in the file on disk, not the unsaved form.
export function DeletePostButton({
  folder,
  title,
  hash,
  savedStatus,
  dirty,
}: {
  folder: string;
  title: string;
  hash: string;
  savedStatus: string;
  dirty: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>({ step: "closed" });
  const live = savedStatus === "published" || savedStatus === "scheduled";

  async function confirmDelete() {
    setState({ step: "deleting" });
    try {
      const { commit } = await api<{ commit: Commit }>(`/api/posts/${folder}`, { method: "DELETE", body: JSON.stringify({ hash }) });
      window.dispatchEvent(new Event("studio:git-changed"));
      if (commit.status === "failed") setState({ step: "commit-failed", message: commit.message });
      else router.push("/");
    } catch (err) {
      setState({ step: "error", message: (err as Error).message });
    }
  }

  const close = () => setState({ step: "closed" });

  return (
    <>
      <button onClick={() => setState({ step: "confirm" })} className="ml-auto text-sm text-red-700 hover:underline">
        Delete
      </button>
      {state.step !== "closed" && (
        <div className="fixed inset-0 z-30 flex items-start justify-center bg-black/30 pt-24" role="dialog" aria-label="Delete post">
          <div className="w-full max-w-lg space-y-4 rounded-lg bg-paper p-6 shadow-xl">
            <h2 className="font-serif text-xl font-semibold">Delete “{title}”?</h2>
            {live ? (
              <p className="text-sm">
                This post is {savedStatus}. Publishing never removes posts from the site, so deleting the file now would leave it
                live with nothing to manage it. Set <strong>Status</strong> to draft, save and publish first, then delete it.
              </p>
            ) : (
              <>
                {state.step === "confirm" && (
                  <div className="space-y-2 text-sm">
                    <p>
                      This deletes the folder <code>posts/{folder}/</code> and everything in it, then commits the deletion to your
                      content repo. You can restore it from Git history.
                    </p>
                    <p className="text-muted">
                      A draft that was never committed can&apos;t be restored. If you once published this post, set it to draft and
                      publish before deleting, or it stays on the site.
                    </p>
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
              </>
            )}
            <div className="flex justify-end gap-2">
              {state.step === "commit-failed" ? (
                <button onClick={() => router.push("/")} className="rounded px-4 py-2 text-sm">
                  Back to posts
                </button>
              ) : (
                <button onClick={close} disabled={state.step === "deleting"} className="rounded px-4 py-2 text-sm">
                  {live ? "Close" : "Cancel"}
                </button>
              )}
              {!live && state.step === "confirm" && (
                <button onClick={confirmDelete} className="rounded bg-red-700 px-4 py-2 text-sm font-medium text-white">
                  Delete post
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
