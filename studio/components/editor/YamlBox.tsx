"use client";

import { useEffect, useState } from "react";
import { parse, stringify } from "yaml";
import { INPUT } from "@/lib/ui";

const toText = (value: unknown) => (value === undefined || value === null ? "" : stringify(value).trimEnd());

// For fields without a dedicated control (faq, attributes, unknown keys): edit as YAML, applied as you type.
export function YamlBox({ id, value, onChange }: { id: string; value: unknown; onChange: (value: unknown) => void }) {
  const [text, setText] = useState(() => toText(value));
  const [error, setError] = useState<string | null>(null);
  const serialized = JSON.stringify(value ?? null);

  const parseText = (t: string): { ok: true; value: unknown } | { ok: false; message: string } => {
    try {
      return { ok: true, value: t.trim() === "" ? null : parse(t) };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  };

  // Re-sync from outside (Reload, Use all) only when the text doesn't already mean `value`.
  useEffect(() => {
    const current = parseText(text);
    if (current.ok && JSON.stringify(current.value ?? null) === serialized) return;
    setText(toText(value));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);

  function handleChange(next: string) {
    setText(next);
    const r = parseText(next);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setError(null);
    if (JSON.stringify(r.value ?? null) !== serialized) onChange(r.value);
  }

  return (
    <div>
      <textarea
        id={id}
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        rows={4}
        spellCheck={false}
        className={`${INPUT} font-mono text-xs`}
      />
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
