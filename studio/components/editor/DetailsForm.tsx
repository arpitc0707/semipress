"use client";

import type { ReactNode } from "react";
import type { FrontmatterField } from "@semipress/cli/lib";
import type { SeriesOption } from "@/lib/series";
import { isEmptyValue } from "@/lib/diff";
import { FieldControl } from "./FieldControl";
import { YamlBox } from "./YamlBox";
import { AI_FIELDS } from "@/lib/publish-fill";

export function DetailsForm({
  fields,
  data,
  onChange,
  seriesOptions,
  top,
  renderAfterField,
  aiNote,
  aiOpen = false,
}: {
  fields: FrontmatterField[];
  data: Record<string, unknown>;
  onChange: (name: string, value: unknown) => void;
  seriesOptions: SeriesOption[];
  top?: ReactNode;
  renderAfterField?: (name: string) => ReactNode;
  aiNote?: ReactNode; // the fill-on-publish status, shown in the For AI tools section
  aiOpen?: boolean; // open that section (while filling, or once filled)
}) {
  const known = new Set(fields.map((f) => f.name));
  const other = Object.fromEntries(Object.entries(data).filter(([k]) => !known.has(k)));
  const visible = fields.filter((f) => f.name !== "series_order" || !isEmptyValue(data.series));
  const isAi = (name: string) => (AI_FIELDS as readonly string[]).includes(name);
  const main = visible.filter((f) => !isAi(f.name));
  const ai = visible.filter((f) => isAi(f.name));

  // Keys the schema doesn't know are edited together as one YAML mapping.
  function changeOther(next: unknown) {
    const obj = next && typeof next === "object" && !Array.isArray(next) ? (next as Record<string, unknown>) : {};
    for (const key of Object.keys(other)) if (!(key in obj)) onChange(key, null);
    for (const [key, value] of Object.entries(obj)) if (!known.has(key)) onChange(key, value);
  }

  const renderField = (field: FrontmatterField) => (
    <div key={field.name}>
      <FieldControl
        field={field}
        value={data[field.name]}
        onChange={(v) => {
          onChange(field.name, v);
          // series_order only makes sense with a series; clearing one clears the other.
          if (field.name === "series" && isEmptyValue(v)) onChange("series_order", null);
        }}
        seriesOptions={seriesOptions}
      />
      {renderAfterField?.(field.name)}
    </div>
  );

  return (
    <div className="space-y-5">
      {top}
      {main.map(renderField)}
      {ai.length > 0 && (
        <details className="space-y-3" open={aiOpen}>
          <summary className="cursor-pointer text-sm font-medium">For AI tools</summary>
          <p className="text-xs text-muted">
            Readers never see these. They go in the post's plain-Markdown version (/p/&lt;slug&gt;.md) that AI tools and agents read. When you set
            Status to Published, the Studio fills in any that are empty from the post.
          </p>
          {aiNote}
          {ai.map(renderField)}
        </details>
      )}
      {/* Collapsed unless the file has keys the form doesn't know, so it stays out of the way. */}
      <details className="space-y-1" open={Object.keys(other).length > 0}>
        <summary className="cursor-pointer text-sm font-medium">Other fields</summary>
        <p className="text-xs text-muted">
          Lines at the top of the file that none of the fields above cover, such as leftovers from an import or a typo in a field name. The
          Studio keeps them exactly as written, and publishing ignores them. Empty for most posts.
        </p>
        <label htmlFor="field-other" className="sr-only">
          Other fields
        </label>
        <YamlBox id="field-other" value={Object.keys(other).length ? other : null} onChange={changeOther} />
      </details>
    </div>
  );
}
