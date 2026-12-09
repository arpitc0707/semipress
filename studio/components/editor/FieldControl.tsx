"use client";

import { useState, type ReactNode } from "react";
import { api } from "@/lib/client";
import { slugify } from "@/lib/slug";
import type { FrontmatterField } from "@semipress/cli/lib";
import type { SeriesOption } from "@/lib/series";
import { INPUT } from "@/lib/ui";
import { statusOptions, statusValue } from "@/lib/status";
import { searchLength } from "@/lib/search-length";
import { YamlBox } from "./YamlBox";

// Option labels read as words ("Published"); the values in the file stay lowercase.
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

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
          <button
            type="button"
            aria-label="Remove"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            className="shrink-0 rounded-md px-2 text-muted transition-colors hover:bg-ink/[0.06] hover:text-ink"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="h-3.5 w-3.5">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...value, ""])}
        className="-mx-2 inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-accent hover:bg-accent/[0.07]"
      >
        <span aria-hidden="true" className="text-base leading-none">+</span> Add
      </button>
    </div>
  );
}

const NEW_SERIES = "__new__";

// The Series field: pick a series, or create one without leaving the post.
// Creating writes series/<slug>.yml (title and slug) and selects it.
function SeriesSelect({
  id,
  value,
  onChange,
  options,
}: {
  id: string;
  value: unknown;
  onChange: (value: unknown) => void;
  options: SeriesOption[];
}) {
  const [extra, setExtra] = useState<SeriesOption[]>([]);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const all = [...options, ...extra.filter((e) => !options.some((o) => o.slug === e.slug))];

  async function create() {
    setError(null);
    try {
      await api("/api/series", { method: "POST", body: JSON.stringify({ title, slug }) });
      setExtra((x) => [...x, { slug, title }]);
      onChange(slug);
      setCreating(false);
      setTitle("");
      setSlug("");
      setSlugEdited(false);
      window.dispatchEvent(new Event("studio:git-changed"));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="space-y-2">
      <select
        id={id}
        value={creating ? NEW_SERIES : String(value ?? "")}
        onChange={(e) => {
          if (e.target.value === NEW_SERIES) return setCreating(true);
          setCreating(false);
          onChange(e.target.value || null);
        }}
        className={INPUT}
      >
        <option value="">None</option>
        {all.map((s) => (
          <option key={s.slug} value={s.slug}>
            {s.title}
          </option>
        ))}
        <option value={NEW_SERIES}>New series…</option>
      </select>
      {creating && (
        <div className="space-y-2 rounded-md border border-ink/15 p-3">
          <label className="block text-sm">
            New series title
            <input
              className={`mt-1 ${INPUT}`}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (!slugEdited) setSlug(slugify(e.target.value));
              }}
            />
          </label>
          <label className="block text-sm">
            New series slug
            <input
              className={`mt-1 font-mono ${INPUT}`}
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value);
                setSlugEdited(true);
              }}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={create} disabled={!title.trim() || !slug} className="rounded bg-ink px-3 py-1.5 text-sm text-white disabled:opacity-40">
              Create series
            </button>
            <button type="button" onClick={() => setCreating(false)} className="px-3 py-1.5 text-sm">
              Cancel
            </button>
          </div>
          <p className="text-xs text-muted">Creates series/{slug || "<slug>"}.yml. Add a blurb later on the Series tab.</p>
        </div>
      )}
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
    control = <SeriesSelect id={id} value={value} onChange={onChange} options={seriesOptions} />;
  } else if (field.name === "status") {
    control = <StatusSelect id={id} value={value} onChange={onChange} />;
  } else if (field.type.includes("|")) {
    const options = field.type.split("|").map((s) => s.trim());
    control = (
      <select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)} className={INPUT}>
        <option value="">Not set</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {capitalize(o)}
          </option>
        ))}
      </select>
    );
  } else if (field.type === "boolean") {
    // A switch: a real checkbox (so it's keyboard- and test-friendly) drawn as a toggle.
    const checked = typeof value === "boolean" ? value : field.default === true;
    return (
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <label htmlFor={id} className="block text-sm font-medium">
            {field.label ?? field.name}
          </label>
          {field.description && <p className="mt-0.5 text-xs text-muted">{field.description}</p>}
        </div>
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="relative mt-0.5 h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-ink/20 outline-none transition-colors before:absolute before:left-0.5 before:top-0.5 before:h-4 before:w-4 before:rounded-full before:bg-white before:shadow-sm before:transition-transform before:content-[''] checked:bg-accent checked:before:translate-x-4 focus-visible:ring-3 focus-visible:ring-accent/25"
        />
      </div>
    );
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

  // The field's help shows only while you're in the field, so the form isn't
  // covered in small print.
  return (
    <div className="group/field space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {field.label ?? field.name}
        {field.required && <span className="text-red-700"> *</span>}
      </label>
      {control}
      <LengthHint name={field.name} value={value} />
      {field.description && (
        <p id={`${id}-help`} className="hidden text-xs leading-relaxed text-muted group-focus-within/field:block">
          {field.description}
        </p>
      )}
    </div>
  );
}

function StatusSelect({ id, value, onChange }: { id: string; value: unknown; onChange: (value: unknown) => void }) {
  return (
    <select id={id} value={statusValue(value)} onChange={(e) => onChange(e.target.value)} className={INPUT}>
      {statusOptions(value).map((o) => (
        <option key={o} value={o}>
          {o === "scheduled" ? "Scheduled (not supported yet)" : capitalize(o)}
        </option>
      ))}
    </select>
  );
}

function LengthHint({ name, value }: { name: string; value: unknown }) {
  const length = searchLength(name, value);
  if (!length || length.count === 0) return null;
  return (
    <p className={`text-xs ${length.over ? "text-amber-800" : "text-muted"}`}>
      {length.count} / {length.limit} characters
      {length.over && " · search results will cut it off"}
    </p>
  );
}
