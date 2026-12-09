"use client";

import type { ReactNode } from "react";
import type { FrontmatterField } from "@semipress/cli/lib";
import type { SeriesOption } from "@/lib/series";
import { isEmptyValue } from "@/lib/diff";
import { FieldControl } from "./FieldControl";
import { YamlBox } from "./YamlBox";
import { AI_FIELDS } from "@/lib/publish-fill";

// The form's sections. Fields not listed here (previous_slugs, say) go in a
// last "More" section; Questions it answers and FAQ have their own.
const GROUPS: Array<{ title: string; fields: string[] }> = [
  { title: "Basics", fields: ["title", "subtitle", "slug"] },
  { title: "Search and sharing", fields: ["description", "summary", "topics"] },
  { title: "Publishing", fields: ["status", "publish_at", "series", "series_order", "level", "comments", "email", "author"] },
];

const SECTION = "space-y-5 border-t border-ink/10 pt-6 first:border-t-0 first:pt-0";
const HEADING = "text-xs font-semibold uppercase tracking-wider text-muted";
const SUMMARY = `${HEADING} cursor-pointer select-none list-none hover:text-ink [&::-webkit-details-marker]:hidden`;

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
  const grouped = new Set(GROUPS.flatMap((g) => g.fields));
  const sections = [
    ...GROUPS.map((g) => ({ title: g.title, fields: g.fields.flatMap((name) => main.filter((f) => f.name === name)) })),
    { title: "More", fields: main.filter((f) => !grouped.has(f.name)) },
  ].filter((section) => section.fields.length > 0);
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
    <div className="space-y-8">
      {top}
      {sections.map((section) => (
        <section key={section.title} className={SECTION} aria-label={section.title}>
          <h3 className={HEADING}>{section.title}</h3>
          {section.fields.map(renderField)}
        </section>
      ))}
      {ai.length > 0 && (
        <details className={`group/ai ${SECTION} [&:not([open])]:space-y-0`} open={aiOpen}>
          <summary className={SUMMARY}>
            <span className="mr-1.5 inline-block transition-transform group-open/ai:rotate-90">›</span>For AI tools
          </summary>
          <p className="text-xs leading-relaxed text-muted">
            Readers never see these. They go in the post's plain-Markdown version (/p/&lt;slug&gt;.md) that AI tools and agents read. When you set
            Status to Published, the Studio fills in any that are empty from the post.
          </p>
          {aiNote}
          {ai.map(renderField)}
        </details>
      )}
      {/* Collapsed unless the file has keys the form doesn't know, so it stays out of the way. */}
      <details className={`group/other ${SECTION} [&:not([open])]:space-y-0`} open={Object.keys(other).length > 0}>
        <summary className={SUMMARY}>
          <span className="mr-1.5 inline-block transition-transform group-open/other:rotate-90">›</span>Other fields
        </summary>
        <p className="text-xs leading-relaxed text-muted">
          Lines at the top of the file that none of the fields above cover, such as leftovers from an import or a typo in a field name. The
          Studio keeps them exactly as written, and the site ignores them. Empty for most posts.
        </p>
        <label htmlFor="field-other" className="sr-only">
          Other fields
        </label>
        <YamlBox id="field-other" value={Object.keys(other).length ? other : null} onChange={changeOther} />
      </details>
    </div>
  );
}
