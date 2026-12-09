"use client";

import type { ReactNode } from "react";
import type { FrontmatterField } from "@semipress/cli/lib";
import type { SeriesOption } from "@/lib/series";
import { isEmptyValue } from "@/lib/diff";
import { FieldControl } from "./FieldControl";
import { YamlBox } from "./YamlBox";

export function DetailsForm({
  fields,
  data,
  onChange,
  seriesOptions,
  top,
  renderAfterField,
}: {
  fields: FrontmatterField[];
  data: Record<string, unknown>;
  onChange: (name: string, value: unknown) => void;
  seriesOptions: SeriesOption[];
  top?: ReactNode;
  renderAfterField?: (name: string) => ReactNode;
}) {
  const known = new Set(fields.map((f) => f.name));
  const other = Object.fromEntries(Object.entries(data).filter(([k]) => !known.has(k)));
  const visible = fields.filter((f) => f.name !== "series_order" || !isEmptyValue(data.series));

  // Keys the schema doesn't know are edited together as one YAML mapping.
  function changeOther(next: unknown) {
    const obj = next && typeof next === "object" && !Array.isArray(next) ? (next as Record<string, unknown>) : {};
    for (const key of Object.keys(other)) if (!(key in obj)) onChange(key, null);
    for (const [key, value] of Object.entries(obj)) if (!known.has(key)) onChange(key, value);
  }

  return (
    <div className="space-y-5">
      {top}
      {visible.map((field) => (
        <div key={field.name}>
          <FieldControl field={field} value={data[field.name]} onChange={(v) => {
              onChange(field.name, v);
              // series_order only makes sense with a series; clearing one clears the other.
              if (field.name === "series" && isEmptyValue(v)) onChange("series_order", null);
            }}
            seriesOptions={seriesOptions} />
          {renderAfterField?.(field.name)}
        </div>
      ))}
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
