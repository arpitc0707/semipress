"use client";

import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { api } from "@/lib/client";
import { INPUT } from "@/lib/ui";
import { emptyOnly, type AiField } from "@/lib/publish-fill";

function formatValue(value: unknown): ReactNode {
  if (Array.isArray(value)) {
    return (
      <ul className="list-disc pl-5">
        {value.map((item, i) => (
          <li key={i}>{typeof item === "object" && item ? `Q: ${(item as { q: string }).q} A: ${(item as { a: string }).a}` : String(item)}</li>
        ))}
      </ul>
    );
  }
  return String(value ?? "");
}

function SuggestionBox({ value, onUse }: { value: unknown; onUse: () => void }) {
  return (
    <div className="mt-2 flex items-start gap-3 rounded-lg border border-accent/25 bg-accent/[0.04] px-3 py-2.5 text-sm" data-testid="suggestion">
      <div className="min-w-0 flex-1">
        <p className="mb-1 text-xs font-medium text-accent">Suggested</p>
        {formatValue(value)}
      </div>
      <button type="button" onClick={onUse} className="shrink-0 rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-white shadow-sm hover:bg-accent/90">
        Use
      </button>
    </div>
  );
}

export function useSuggestions({
  body,
  data,
  setData,
}: {
  body: string;
  data: Record<string, unknown>;
  setData: Dispatch<SetStateAction<Record<string, unknown>>>;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [instructions, setInstructions] = useState("");
  const [showInstructions, setShowInstructions] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<Record<string, unknown> | null>(null);
  const [undo, setUndo] = useState<Record<string, unknown> | null>(null);
  // Filling Questions it answers and FAQ when Status becomes Published.
  const [aiFill, setAiFill] = useState<{ state: "running" | "done" | "error"; message: string } | null>(null);

  useEffect(() => {
    api<{ available: boolean }>("/api/suggest")
      .then((r) => setAvailable(r.available))
      .catch(() => setAvailable(false));
  }, []);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const r = await api<{ suggestion: Record<string, unknown> }>("/api/suggest", {
        method: "POST",
        body: JSON.stringify({ body, frontmatter: data, instructions }),
      });
      setSuggestion(r.suggestion);
      setUndo(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  // Asks Claude for the given still-empty fields and fills only those that
  // are still empty when it answers. Nothing is written until Save.
  async function fillOnPublish(fields: AiField[], frontmatter: Record<string, unknown>) {
    if (!fields.length) return;
    if (!available) {
      setAiFill({ state: "error", message: "Couldn't fill these in: Suggest metadata needs Claude Code installed and signed in on this machine. Fill them in yourself, or leave them empty." });
      return;
    }
    setAiFill({ state: "running", message: "Writing these from the post with Claude Code…" });
    try {
      const r = await api<{ suggestion: Record<string, unknown> }>("/api/suggest", {
        method: "POST",
        body: JSON.stringify({ body, frontmatter, fields }),
      });
      setData((d) => ({ ...d, ...emptyOnly(d, r.suggestion) }));
      setAiFill({ state: "done", message: "Filled in from the post because you set Status to Published. Review them, then save." });
    } catch (err) {
      setAiFill({ state: "error", message: `Couldn't fill these in: ${(err as Error).message}` });
    }
  }

  function applyOne(name: string) {
    if (!suggestion || !(name in suggestion)) return;
    const value = suggestion[name];
    setData((d) => ({ ...d, [name]: value }));
    setSuggestion((s) => {
      if (!s) return s;
      const rest = { ...s };
      delete rest[name];
      return Object.keys(rest).length ? rest : null;
    });
  }

  function applyAll() {
    if (!suggestion) return;
    setUndo(Object.fromEntries(Object.keys(suggestion).map((k) => [k, data[k]])));
    setData((d) => ({ ...d, ...suggestion }));
    setSuggestion(null);
  }

  function undoAll() {
    if (!undo) return;
    setData((d) => ({ ...d, ...undo }));
    setUndo(null);
  }

  const panel = (
    <div className="space-y-3 rounded-lg border border-ink/10 bg-white/60 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={run}
          disabled={!available || running}
          title={available === false ? "Claude Code isn't installed or can't be run" : undefined}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-accent/90 disabled:opacity-50"
        >
          {running ? "Suggesting…" : "Suggest metadata"}
        </button>
        {!showInstructions && (
          <button type="button" onClick={() => setShowInstructions(true)} className="text-sm text-muted hover:text-ink">
            Add instructions
          </button>
        )}
        {suggestion && (
          <button type="button" onClick={applyAll} className="text-sm font-medium text-accent">
            Use all
          </button>
        )}
        {undo && (
          <button type="button" onClick={undoAll} className="rounded-md px-2 py-1 text-sm text-muted hover:bg-ink/[0.06] hover:text-ink">
            Undo
          </button>
        )}
        <span className="ml-auto text-xs text-muted">Drafts search and AI fields from the post</span>
      </div>
      {showInstructions && (
        <div className="space-y-1">
          <label htmlFor="suggest-instructions" className="block text-xs font-medium text-muted">
            Instructions for this run
          </label>
          <input
            id="suggest-instructions"
            autoFocus
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="For example: make the description punchier"
            className={INPUT}
          />
        </div>
      )}
      {available === false && <p className="text-xs text-muted">Suggest metadata needs Claude Code installed and signed in on this machine.</p>}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );

  const renderAfterField = (name: string) =>
    suggestion && name in suggestion ? <SuggestionBox value={suggestion[name]} onUse={() => applyOne(name)} /> : null;

  const aiNote = aiFill ? (
    <p role={aiFill.state === "error" ? "alert" : "status"} className={`text-xs ${aiFill.state === "error" ? "text-red-700" : "text-accent"}`}>
      {aiFill.message}
    </p>
  ) : null;

  return { panel, renderAfterField, clearUndo: () => setUndo(null), fillOnPublish, aiNote, aiOpen: aiFill !== null || (!!suggestion && ("answers" in suggestion || "faq" in suggestion)) };
}
