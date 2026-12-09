"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import type { ColorKey, FontRole, FrontmatterField, Theme } from "@semipress/cli/lib";
import { INPUT } from "@/lib/ui";
import { assetUrl } from "@/lib/asset-url";
import { fromForm, toForm, type ThemeForm } from "@/lib/theme-form";
import {
  fromFile,
  getPath,
  IMAGE_FIELDS,
  imageChoices,
  LINK_FIELDS,
  setPath,
  SITE_SECTIONS,
  siteChanges,
  TEXTAREA_FIELDS,
  type SiteLink,
} from "@/lib/site-form";
import { GitStatus } from "@/components/GitStatus";
import { Header } from "@/components/Header";
import { PublishButton } from "@/components/PublishButton";
import { EditorTitle, FileBanners, useFileEditor, useUnsavedGuard } from "@/components/useFileEditor";
import { ThemeSection, type FontFileInfo, type ThemePreview } from "./ThemeSection";
import { SitePreview } from "./SitePreview";
import { Loading } from "@/components/Loading";

type Loaded = {
  raw: string;
  hash: string;
  data: Record<string, unknown>;
  theme: Theme;
  fontFiles: FontFileInfo[];
  imageFiles: string[];
};

function LinkRows({ id, noun, value, onChange }: { id: string; noun: string; value: SiteLink[]; onChange: (v: SiteLink[]) => void }) {
  const move = (i: number, by: number) => {
    const next = [...value];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  return (
    <div id={id} className="space-y-2">
      {value.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            aria-label={`${noun} ${i + 1} label`}
            placeholder="Label"
            value={row.label ?? ""}
            onChange={(e) => onChange(value.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))}
            className={INPUT}
          />
          <input
            aria-label={`${noun} ${i + 1} address`}
            placeholder="/about or https://…"
            value={row.href ?? ""}
            onChange={(e) => onChange(value.map((r, j) => (j === i ? { ...r, href: e.target.value } : r)))}
            className={`${INPUT} font-mono`}
          />
          <button type="button" aria-label={`Move ${noun.toLowerCase()} ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)} className="px-1 text-muted disabled:opacity-30">
            ↑
          </button>
          <button
            type="button"
            aria-label={`Move ${noun.toLowerCase()} ${i + 1} down`}
            disabled={i === value.length - 1}
            onClick={() => move(i, 1)}
            className="px-1 text-muted disabled:opacity-30"
          >
            ↓
          </button>
          <button type="button" aria-label={`Remove ${noun.toLowerCase()} ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))} className="px-1 text-muted">
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, { label: "", href: "" }])} className="text-sm text-accent">
        + Add link
      </button>
    </div>
  );
}

function ImagePicker({ id, value, files, onChange }: { id: string; value: string; files: string[]; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-ink/10 bg-white">
        {value ? <img src={assetUrl(value)} alt="" className="max-h-11 max-w-11" /> : <span className="text-xs text-muted">None</span>}
      </div>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>
        <option value="">None</option>
        {value && !files.includes(value) && <option value={value}>{value} (not in assets/)</option>}
        {files.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>
    </div>
  );
}

// Every site.yml setting, in sections, with one Save for the whole tab.
export function SiteEditor({
  fields,
  defaultColors,
  defaultFonts,
}: {
  fields: FrontmatterField[];
  defaultColors: Record<ColorKey, string>;
  defaultFonts: Record<FontRole, string>;
}) {
  const [data, setData] = useState<Record<string, unknown>>({});
  const [themeForm, setThemeForm] = useState<ThemeForm>(() => toForm({}));
  const [focused, setFocused] = useState<string | null>(null);
  const editor = useFileEditor<Loaded>("/api/site", (r) => {
    setData(fromFile(r.data));
    setThemeForm(toForm(r.theme));
  });
  const { loaded } = editor;

  const theme = useMemo(() => fromForm(themeForm), [themeForm]);
  const themeJson = JSON.stringify(theme);

  // The theme's CSS for the sample and the site preview, rebuilt from the
  // unsaved choices.
  const [themePreview, setThemePreview] = useState<ThemePreview | null>(null);
  const [themeError, setThemeError] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      api<ThemePreview>("/api/site/preview", { method: "POST", body: JSON.stringify({ theme: JSON.parse(themeJson) }) })
        .then((r) => {
          if (stale) return;
          setThemePreview(r);
          setThemeError(null);
        })
        .catch((err) => !stale && setThemeError(err.message));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [themeJson]);
  const changes = useMemo(
    () => (loaded ? siteChanges({ data: loaded.data, theme: fromForm(toForm(loaded.theme)) }, { data, theme }) : {}),
    [loaded, data, theme],
  );
  const dirty = Object.keys(changes).length > 0;
  useUnsavedGuard(dirty);
  const save = (force = false) => editor.save({ changes }, force);
  const byName = new Map(fields.map((f) => [f.name, f]));

  function control(name: string) {
    const id = `site-${name.replace(/\./g, "-")}`;
    const value = getPath(data, name);
    const set = (v: unknown) => setData((d) => setPath(d, name, v));
    if (LINK_FIELDS.has(name)) return <LinkRows id={id} noun={name === "nav" ? "Nav link" : "Footer link"} value={Array.isArray(value) ? (value as SiteLink[]) : []} onChange={set} />;
    if (IMAGE_FIELDS.has(name)) {
      return <ImagePicker id={id} value={typeof value === "string" ? value : ""} files={imageChoices(name, loaded?.imageFiles ?? [])} onChange={set} />;
    }
    const text = typeof value === "string" ? value : "";
    if (TEXTAREA_FIELDS.has(name)) {
      return <textarea id={id} value={text} rows={6} onChange={(e) => set(e.target.value)} className={`${INPUT} font-mono`} />;
    }
    return <input id={id} value={text} onChange={(e) => set(e.target.value)} className={INPUT} />;
  }

  let content;
  if (editor.loadError) {
    content = (
      <p role="alert" className="text-red-700">
        {editor.loadError}
      </p>
    );
  } else if (!loaded) {
    content = <Loading />;
  } else {
    content = (
      <>
        <EditorTitle title="Site" dirty={dirty} saving={editor.saving} onSave={() => save()} />
        <p className="-mt-4 mb-6 text-sm text-muted">Settings for the whole site, saved to site.yml. Choose Update site to make a change live.</p>
        <FileBanners file="site.yml" dirty={dirty} editor={editor} onKeepMine={() => save(true)} />
        <fieldset disabled={editor.saving} className="space-y-10">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-10">
          {SITE_SECTIONS.map((section) => (
            <section key={section.title} aria-labelledby={`section-${section.title}`}>
              <h2 id={`section-${section.title}`} className="mb-5 border-b pb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                {section.title}
              </h2>
              <div className="max-w-2xl space-y-5">
                {section.fields.map((name) => {
                  const field = byName.get(name);
                  const id = `site-${name.replace(/\./g, "-")}`;
                  return (
                    // The help shows only while you're in the field, as on a post's Details.
                    <div key={name} onFocus={() => setFocused(name)} className="group/field">
                      <label htmlFor={id} className="block text-sm font-medium">
                        {field?.label ?? name}
                        {field?.required && <span className="text-red-700"> *</span>}
                      </label>
                      <div className="mt-1">{control(name)}</div>
                      {field?.description && (
                        <p className="mt-1.5 hidden text-xs leading-relaxed text-muted group-focus-within/field:block">{field.description}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          </div>
          <div className="lg:sticky lg:top-20 lg:self-start">
            <SitePreview data={data} focused={focused} themeCss={themePreview?.css ?? ""} />
          </div>
          </div>
          <ThemeSection
            preview={themePreview}
            previewError={themeError}
            form={themeForm}
            setForm={setThemeForm}
            fontFiles={loaded.fontFiles}
            defaultColors={defaultColors}
            defaultFonts={defaultFonts}
          />
        </fieldset>
      </>
    );
  }

  return (
    <>
      <Header>
        <GitStatus />
        <PublishButton
          beforePublish={dirty ? async () => window.confirm("The site settings have unsaved changes. Save them and continue to update the site?") && (await save()) : undefined}
        />
      </Header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        {content}
      </main>
    </>
  );
}
