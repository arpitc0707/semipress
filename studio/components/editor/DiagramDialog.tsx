"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import {
  defaultTopic,
  diagramLineAt,
  erdPage,
  formatDiagramLine,
  insertDiagramLine,
  replaceLine,
  type DiagramFormat,
} from "@/lib/diagram-text";

type Version = { name: string; alt: string; caption: string; content: string; label: string };

export type DiagramTarget =
  | { kind: "new"; selection: string; at: number }
  | { kind: "refine"; src: string; alt: string; caption: string; start: number; end: number };

const FORMATS: { value: DiagramFormat; label: string; hint: string }[] = [
  { value: "canvas", label: "Diagram", hint: "Boxes, labels and arrows on a fixed canvas, for concepts and comparisons." },
  { value: "erd", label: "Entity relationship diagram", hint: "Tables, their attributes and how they relate (mermaid)." },
];

// The live preview frame: canvas HTML as is, an ERD in the same page the file
// will hold (colours approximate until "Preview as published").
const PREVIEW_THEME = { font: "Inter", text: "#1a1a1a", accent: "#00576c", accentTint: "#bfd5da", background: "#ffffff" };

export function DiagramDialog({
  target,
  title,
  body,
  onApply,
  onClose,
}: {
  target: DiagramTarget;
  title: string;
  body: string;
  onApply: (nextBody: string) => void;
  onClose: () => void;
}) {
  const refining = target.kind === "refine";
  const [format, setFormat] = useState<DiagramFormat>("canvas");
  const [topics, setTopics] = useState<string[]>([]);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [topic, setTopic] = useState(defaultTopic(body) ?? "");
  const [instructions, setInstructions] = useState("");
  const [change, setChange] = useState("");
  const [versions, setVersions] = useState<Version[]>([]);
  const [current, setCurrent] = useState(-1);
  const [name, setName] = useState("");
  const [alt, setAlt] = useState(refining ? target.alt : "");
  const [caption, setCaption] = useState(refining ? target.caption : "");
  const [busy, setBusy] = useState<null | "generating" | "rendering" | "saving">(null);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    api<{ topics: string[]; available: boolean }>("/api/diagrams/topics")
      .then((r) => {
        setTopics(r.topics);
        setAvailable(r.available);
        setTopic((t) => t || r.topics[0] || "");
      })
      .catch((err) => setError(err.message));
    if (target.kind === "refine") {
      api<{ format: DiagramFormat; content: string }>(`/api/diagrams/source?src=${encodeURIComponent(target.src)}`)
        .then((r) => {
          const file = target.src.split("/").pop()!.replace(/\.html$/, "");
          setFormat(r.format);
          setTopic(target.src.split("/")[1]);
          setName(file);
          setVersions([{ name: file, alt: target.alt, caption: target.caption, content: r.content, label: "saved" }]);
          setCurrent(0);
        })
        .catch((err) => setError(err.message));
    }
    return () => abort.current?.abort();
  }, [target]);

  const shown = versions[current];
  const selection = target.kind === "new" ? target.selection : "";
  const request = (extra: Record<string, unknown>) => ({ format, selection, title, body, instructions, ...extra });

  async function generate(previous?: Version) {
    setBusy("generating");
    setError(null);
    setPublished(null);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const r = await api<Omit<Version, "label">>("/api/diagrams/generate", {
        method: "POST",
        body: JSON.stringify(request(previous ? { previous: previous.content, change } : {})),
        signal: controller.signal,
      });
      const next = [...versions, { ...r, label: `v${versions.filter((v) => v.label !== "saved").length + 1}` }];
      setVersions(next);
      setCurrent(next.length - 1);
      if (!refining || !name) setName(r.name);
      if (!refining || !alt) setAlt(r.alt);
      if (!refining || !caption) setCaption(r.caption);
      setChange("");
    } catch (err) {
      if (!controller.signal.aborted) setError((err as Error).message);
    } finally {
      abort.current = null;
      setBusy(null);
    }
  }

  function cancel() {
    abort.current?.abort();
  }

  async function previewPublished() {
    if (!shown) return;
    setBusy("rendering");
    setError(null);
    try {
      const res = await fetch("/api/diagrams/render", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ format, content: shown.content }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? "Couldn't render the diagram");
      setPublished(URL.createObjectURL(await res.blob()));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!shown) return;
    setBusy("saving");
    setError(null);
    try {
      const { src } = await api<{ src: string }>("/api/diagrams/save", {
        method: "POST",
        body: JSON.stringify({ topic, name, format, content: shown.content, replace: refining ? target.src : undefined }),
      });
      const line = formatDiagramLine({ src, alt, caption });
      if (target.kind === "refine") {
        // The line may have moved if the body changed; find it again by src.
        const at = diagramLineAt(body, target.start);
        const pos = at && at.src === target.src ? at : null;
        onApply(pos ? replaceLine(body, pos.start, pos.end, line) : body);
      } else {
        onApply(insertDiagramLine(body, target.at, line).body);
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  async function copyForClaudeDesign() {
    try {
      const { prompt } = await api<{ prompt: string }>("/api/diagrams/prompt", {
        method: "POST",
        body: JSON.stringify(request(shown && refining ? { previous: shown.content, change } : {})),
      });
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function close() {
    const unsaved = versions.some((v) => v.label !== "saved");
    if (unsaved && !window.confirm("Close without saving? The versions you generated will be lost.")) return;
    cancel();
    onClose();
  }

  const frame = shown ? (format === "canvas" ? shown.content : erdPage(shown.content, PREVIEW_THEME)) : null;
  const input = "w-full rounded-md border border-ink/15 bg-white px-2 py-1.5 text-sm";

  return (
    <div className="fixed inset-0 z-30 flex items-start justify-center bg-ink/25 backdrop-blur-[2px] pt-10" role="dialog" aria-label={refining ? "Refine diagram" : "Make diagram"}>
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-xl bg-paper shadow-2xl ring-1 ring-ink/10">
        <div className="flex items-center justify-between border-b px-6 py-3">
          <h2 className="text-lg font-semibold tracking-tight">{refining ? "Refine diagram" : "Make diagram"}</h2>
          <button onClick={close} className="text-sm text-muted hover:text-ink">
            Close
          </button>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[320px_1fr] gap-6 overflow-y-auto px-6 py-4">
          <div className="space-y-4 text-sm">
            {available === false && (
              <p role="alert" className="text-red-700">
                Claude Code isn&apos;t installed: no <code>claude</code> command was found. Install it to make diagrams, or use Open in Claude
                Design.
              </p>
            )}
            {!refining && (
              <>
                <div>
                  <p className="text-xs font-medium uppercase text-muted">Selected text</p>
                  <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-muted">{selection}</p>
                </div>
                <fieldset>
                  <legend className="text-xs font-medium uppercase text-muted">Format</legend>
                  {FORMATS.map((f) => (
                    <label key={f.value} className="mt-1 flex gap-2">
                      <input type="radio" name="format" checked={format === f.value} disabled={versions.length > 0} onChange={() => setFormat(f.value)} />
                      <span>
                        {f.label}
                        <span className="block text-xs text-muted">{f.hint}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <label className="block">
                  <span className="text-xs font-medium uppercase text-muted">Instructions (optional)</span>
                  <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={3} className={`${input} mt-1`} placeholder="For example: compare Slack and Notion side by side" />
                </label>
              </>
            )}
            {versions.length === 0 && !refining ? (
              <button
                onClick={() => generate()}
                disabled={busy !== null || available === false}
                className="w-full rounded-md bg-accent px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-accent/90 disabled:opacity-40"
              >
                Generate
              </button>
            ) : (
              <label className="block">
                <span className="text-xs font-medium uppercase text-muted">Change…</span>
                <textarea value={change} onChange={(e) => setChange(e.target.value)} rows={3} className={`${input} mt-1`} placeholder="For example: make it flow top-down" />
                <button
                  onClick={() => generate(shown)}
                  disabled={busy !== null || !shown || !change.trim() || available === false}
                  className="mt-2 w-full rounded-md bg-accent px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-accent/90 disabled:opacity-40"
                >
                  Make this change
                </button>
              </label>
            )}
            {busy === "generating" && (
              <div role="status" className="flex items-center gap-2 text-muted">
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-transparent" aria-hidden="true" />
                Claude Code is drawing… this can take a minute or two.
                <button onClick={cancel} className="ml-auto underline">
                  Cancel
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="text-red-700">
                {error}
              </p>
            )}
            <button onClick={copyForClaudeDesign} className="text-xs text-muted underline">
              {copied ? "Copied the prompt" : "Open in Claude Design (copy the prompt and style brief)"}
            </button>
          </div>
          <div className="flex min-h-[420px] flex-col gap-3">
            {versions.length > 1 && (
              <div className="flex gap-1 text-sm" role="tablist" aria-label="Versions">
                {versions.map((v, i) => (
                  <button
                    key={i}
                    role="tab"
                    aria-selected={i === current}
                    onClick={() => {
                      setCurrent(i);
                      setPublished(null);
                    }}
                    className={`rounded px-2 py-1 ${i === current ? "bg-ink text-white" : "border"}`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            )}
            <div className="relative flex-1 overflow-auto rounded border bg-white">
              {published ? (
                <img src={published} alt="The diagram as it will be published" className="w-full" />
              ) : frame ? (
                <iframe title="Diagram preview" sandbox="allow-scripts" srcDoc={frame} className="h-[460px] w-full" />
              ) : (
                <p className="p-6 text-sm text-muted">{refining ? "Loading the diagram…" : "Generate to see a diagram here."}</p>
              )}
            </div>
            {shown && (
              <>
                <div className="flex gap-3 text-sm">
                  {published ? (
                    <button onClick={() => setPublished(null)} className="underline">
                      Back to the live preview
                    </button>
                  ) : (
                    <button onClick={previewPublished} disabled={busy !== null} className="underline disabled:opacity-40">
                      {busy === "rendering" ? "Rendering…" : "Preview as published"}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <label>
                    <span className="text-xs font-medium uppercase text-muted">Folder</span>
                    <input list="diagram-topics" value={topic} onChange={(e) => setTopic(e.target.value)} disabled={refining} className={`${input} mt-1`} />
                    <datalist id="diagram-topics">
                      {topics.map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                  </label>
                  <label>
                    <span className="text-xs font-medium uppercase text-muted">File name</span>
                    <input value={name} onChange={(e) => setName(e.target.value)} disabled={refining} className={`${input} mt-1`} />
                  </label>
                  <label className="col-span-2">
                    <span className="text-xs font-medium uppercase text-muted">Alt text</span>
                    <input value={alt} onChange={(e) => setAlt(e.target.value)} className={`${input} mt-1`} />
                  </label>
                  <label className="col-span-2">
                    <span className="text-xs font-medium uppercase text-muted">Caption</span>
                    <input value={caption} onChange={(e) => setCaption(e.target.value)} className={`${input} mt-1`} />
                  </label>
                </div>
                <p className="text-xs text-muted">
                  {refining
                    ? `Saving overwrites ${target.src} and updates its alt text and caption in the post.`
                    : `Saving writes diagrams/${topic || "<folder>"}/${name || "<name>"}.html and adds a ::diagram line after the selected paragraph. Save the post afterwards as usual.`}
                </p>
                <div className="flex justify-end">
                  <button
                    onClick={save}
                    disabled={busy !== null || !topic || !name || (refining && versions[current]?.label === "saved")}
                    className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-ink/85 disabled:opacity-40"
                  >
                    {busy === "saving" ? "Saving…" : refining ? "Save this version" : "Save diagram"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
