"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { INPUT } from "@/lib/ui";
import type { Newsletter, NewsletterMode } from "@/lib/newsletter";
import { Modal } from "@/components/Modal";

// Plain styling close to how a newsletter editor shows pasted content. The
// copied HTML itself carries no styles.
const FRAME_CSS =
  "body{font:17px/1.6 Georgia,serif;color:#222;margin:0;padding:20px;max-width:640px}" +
  "img{max-width:100%;height:auto}figure{margin:1.5em 0}figcaption{margin-top:.5em;font-size:.85em;color:#666}blockquote{border-left:3px solid #ccc;margin:1em 0;padding-left:1em;color:#444}" +
  "pre{background:#f4f4f4;padding:12px;overflow:auto}code{font-size:.9em}a{color:#1a5fb4}";

async function copyHtml(html: string, text: string) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) }),
    ]);
  } else {
    await navigator.clipboard.writeText(text);
  }
}

// `primary` marks the dialog's main action (Copy body).
function CopyButton({ label, onCopy, disabled = false, primary = false }: { label: string; onCopy: () => Promise<void>; disabled?: boolean; primary?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={async () => {
        try {
          await onCopy();
          setState("copied");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 2000);
      }}
      className={
        primary
          ? "shrink-0 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-accent/90 disabled:opacity-40"
          : "shrink-0 rounded-md border border-ink/15 px-3 py-1 text-sm hover:bg-ink/[0.04] disabled:opacity-40"
      }
    >
      {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : label}
    </button>
  );
}

// Copies an email version of the saved post, to paste into a new post in the
// newsletter provider's editor (Substack's, for example).
export function NewsletterDialog({ folder, dirty, onClose }: { folder: string; dirty: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<NewsletterMode>("full");
  const [diagram, setDiagram] = useState<string | undefined>(undefined); // undefined: the default (first)
  const [email, setEmail] = useState<Newsletter | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    let stale = false;
    setLoading(true);
    const query = new URLSearchParams({ mode });
    if (diagram !== undefined) query.set("diagram", diagram || "none");
    api<Newsletter>(`/api/posts/${folder}/newsletter?${query}`)
      .then((r) => {
        if (stale) return;
        setEmail(r);
        setError(null);
      })
      .catch((err) => !stale && setError(err.message))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [folder, mode, diagram]);

  // Escape closes it: Modal handles that.

  const plainText = () => frame.current?.contentDocument?.body?.innerText ?? "";
  const warnings = [...(dirty ? ["You have unsaved edits; this copies the saved version. Save first to include them."] : []), ...(email?.warnings ?? [])];

  return (
    <Modal label="Copy for newsletter" onClose={onClose} width="max-w-3xl">
      <div className="flex max-h-[85vh] flex-col">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <h2 className="text-lg font-semibold tracking-tight">Copy for newsletter</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="px-2 text-muted">
            ✕
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-6 py-4">
          <p className="text-sm text-muted">
            {mode === "full"
              ? "Paste into a new post in your newsletter's editor (for example Substack's): the title and subtitle into their own boxes, the body below them."
              : "A short blurb about this post (summary, a diagram and a link) to add to another newsletter issue."}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <div role="radiogroup" aria-label="Version" className="flex rounded-md border border-ink/15 text-sm">
              {(["full", "teaser"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={`px-3 py-1 ${mode === m ? "bg-ink text-white" : ""}`}
                >
                  {m === "teaser" ? "Teaser" : "Full post"}
                </button>
              ))}
            </div>
            {mode === "teaser" && email && (
              <label className="flex items-center gap-2 text-sm">
                Diagram
                <select value={email.diagram ?? ""} onChange={(e) => setDiagram(e.target.value)} className={`${INPUT} w-auto`}>
                  <option value="">None</option>
                  {email.diagrams.map((d) => (
                    <option key={d.src} value={d.src}>
                      {d.caption || d.alt || d.src}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          {loading && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted">
              <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-ink/15 border-t-ink" />
              Preparing the email and checking its diagrams are online…
            </p>
          )}
          {warnings.length > 0 && (
            <ul role="status" className="space-y-1 rounded bg-amber-50 px-4 py-2 text-sm text-amber-900">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {email && (
            <>
              {mode === "full" && (
              <div className="space-y-2">
                {[
                  { label: "Title", value: email.title },
                  { label: "Subtitle", value: email.subtitle },
                ].map(({ label, value }) => (
                  <div key={label} className="flex items-center gap-3">
                    <span className="w-16 shrink-0 text-sm text-muted">{label}</span>
                    <span className="flex-1 truncate text-sm">{value || <em className="text-muted">none</em>}</span>
                    {value && <CopyButton label={`Copy ${label.toLowerCase()}`} onCopy={() => navigator.clipboard.writeText(value)} />}
                  </div>
                ))}
              </div>
              )}
              <iframe
                ref={frame}
                title="Email preview"
                aria-busy={loading}
                sandbox="allow-same-origin"
                srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>${FRAME_CSS}</style></head><body>${email.html}</body></html>`}
                className={`h-[45vh] w-full rounded border border-ink/10 bg-white transition-opacity ${loading ? "opacity-40" : ""}`}
              />
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t px-6 py-4">
          <CopyButton label="Copy body" primary disabled={!email?.siteUrl || loading} onCopy={() => copyHtml(email!.html, plainText())} />
        </div>
      </div>
    </Modal>
  );
}
