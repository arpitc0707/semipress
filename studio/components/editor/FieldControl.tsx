"use client";

import type { ReactNode } from "react";
import type { FrontmatterField } from "@semipress/cli/lib";
import type { SeriesOption } from "@/lib/series";
import { INPUT } from "@/lib/ui";
import { YamlBox } from "./YamlBox";

// datetime-local needs YYYY-MM-DDTHH:MM; a date-only value shows as midnight.
function toDateTimeLocal(value: unknown): string {
  if (typeof value !== "string") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T00:00`;
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) ? value.slice(0, 16) : "";
}

function StringList({ id, value, onChange }: { id: string; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div id={id} className="space-y-2">
      {value.map((item, i) => (
        <div key={i} className="flex gap-2">
          <input value={item} onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))} className={INPUT} />
          <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))} className="px-2 text-muted">
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, ""])} className="text-sm text-accent">
        + Add
      </button>
    </div>
  );
}

export function FieldControl({
  field,
  value,
  onChange,
  seriesOptions,
}: {
  field: FrontmatterField;
  value: unknown;
  onChange: (value: unknown) => void;
  seriesOptions: SeriesOption[];
}) {
  const id = `field-${field.name}`;
  let control: ReactNode;

  if (field.name === "series") {
    control = (
      <select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)} className={INPUT}>
        <option value="">None</option>
        {seriesOptions.map((s) => (
          <option key={s.slug} value={s.slug}>
            {s.title}
          </option>
        ))}
      </select>
    );
  } else if (field.type.includes("|")) {
    const options = field.type.split("|").map((s) => s.trim());
    control = (
      <select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)} className={INPUT}>
        <option value="">—</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  } else if (field.type === "boolean") {
    control = <input id={id} type="checkbox" checked={typeof value === "boolean" ? value : field.default === true} onChange={(e) => onChange(e.target.checked)} />;
  } else if (field.type === "number") {
    control = (
      <input
        id={id}
        type="number"
        value={value === undefined || value === null ? "" : String(value)}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        className={INPUT}
      />
    );
  } else if (field.type === "date") {
    control = (
      <input id={id} type="datetime-local" value={toDateTimeLocal(value)} onChange={(e) => onChange(e.target.value || null)} className={INPUT} />
    );
  } else if (field.type === "string[]") {
    control = <StringList id={id} value={Array.isArray(value) ? value.map(String) : []} onChange={onChange} />;
  } else if (field.type === "string") {
    control =
      field.name === "summary" || field.name === "description" ? (
        <textarea id={id} rows={field.name === "summary" ? 4 : 2} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={INPUT} />
      ) : (
        <input id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={INPUT} />
      );
  } else {
    control = <YamlBox id={id} value={value} onChange={onChange} />;
  }

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {field.label ?? field.name}
        {field.required && <span className="text-red-700"> *</span>}
      </label>
      {control}
      {field.description && <p className="text-xs text-muted">{field.description}</p>}
    </div>
  );
}
