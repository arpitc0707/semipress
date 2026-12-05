"use client";

import { useEffect, useState } from "react";
import { parse, stringify } from "yaml";
import { INPUT } from "@/lib/ui";

const toText = (value: unknown) => (value === undefined || value === null ? "" : stringify(value).trimEnd());

// For fields without a dedicated control (faq, attributes, unknown keys): edit as YAML, applied on blur.
export function YamlBox({ id, value, onChange }: { id: string; value: unknown; onChange: (value: unknown) => void }) {
  const [text, setText] = useState(() => toText(value));
  const [error, setError] = useState<string | null>(null);
  const serialized = JSON.stringify(value ?? null);

  useEffect(() => {
    setText(toText(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);

  function commit() {
    try {
      const parsed = text.trim() === "" ? null : parse(text);
      setError(null);
      if (JSON.stringify(parsed ?? null) !== serialized) onChange(parsed);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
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
