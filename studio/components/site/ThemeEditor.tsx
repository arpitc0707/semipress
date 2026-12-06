"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ColorKey, FontFace, FontRole, Theme } from "@semipress/cli/lib";
import { api, ApiError } from "@/lib/client";
import { INPUT } from "@/lib/ui";
import {
  COLOR_FIELDS,
  describeFace,
  FONT_FIELDS,
  fromForm,
  missingBold,
  sameTheme,
  toForm,
  toHex6,
  type ThemeForm,
} from "@/lib/theme-form";
import { GitStatus } from "@/components/GitStatus";
import { Header } from "@/components/Header";
import { PublishButton } from "@/components/PublishButton";
import { Tabs } from "@/components/Tabs";
import { ThemeSample } from "./ThemeSample";

type Loaded = { raw: string; hash: string; theme: Theme; fontFiles: { path: string; face: FontFace | null }[] };

function Banner({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="mb-4 rounded bg-amber-50 px-4 py-2 text-sm text-amber-900">
      {children}
    </div>
  );
}

export function ThemeEditor({
  defaultColors,
  defaultFonts,
}: {
  defaultColors: Record<ColorKey, string>;
  defaultFonts: Record<FontRole, string>;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [form, setForm] = useState<ThemeForm | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [externalChange, setExternalChange] = useState(false);
  const [preview, setPreview] = useState<{ css: string; contrast: number } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const baselineHash = useRef<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<Loaded>("/api/site");
    baselineHash.current = r.hash;
    setLoaded(r);
    setForm(toForm(r.theme));
    setConflict(false);
    setExternalChange(false);
    setError(null);
  }, []);

  useEffect(() => {
    load().catch((err) => setLoadError(err.message));
  }, [load]);

  const theme = useMemo(() => (form ? fromForm(form) : null), [form]);
  const dirty = !!loaded && !!theme && !sameTheme(theme, fromForm(toForm(loaded.theme)));

  // Rebuild the sample's CSS from the unsaved choices.
  useEffect(() => {
    if (!theme) return;
    let stale = false;
    const timer = setTimeout(() => {
      api<{ css: string; contrast: number }>("/api/site/preview", { method: "POST", body: JSON.stringify({ theme }) })
        .then((r) => {
          if (stale) return;
          setPreview(r);
          setPreviewError(null);
        })
        .catch((err) => !stale && setPreviewError(err.message));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [theme]);

  const save = useCallback(
    async (force = false): Promise<boolean> => {
      if (!loaded || !theme) return false;
      setSaving(true);
      setError(null);
      try {
        await api("/api/site", { method: "PUT", body: JSON.stringify({ baseRaw: loaded.raw, theme, force }) });
        await load();
        window.dispatchEvent(new Event("studio:git-changed"));
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) setConflict(true);
        else setError((err as Error).message);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [loaded, theme, load],
  );

  const reload = useCallback(() => {
    if (dirty && !window.confirm("Discard your unsaved edits and reload site.yml?")) return;
    load().catch((err) => setError(err.message));
  }, [dirty, load]);

  // Warn early when site.yml changes outside the Studio.
  useEffect(() => {
    if (!loaded) return;
    const timer = setInterval(async () => {
      try {
        const startedWith = loaded.hash;
        const { hash } = await api<{ hash: string }>("/api/site?hashOnly=1");
        if (baselineHash.current !== startedWith) return;
        if (hash !== startedWith) setExternalChange(true);
      } catch {
        // Retried on the next tick.
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [loaded]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const setColor = (key: ColorKey, value: string) => setForm((f) => f && { ...f, colors: { ...f.colors, [key]: value } });
  const setFont = (role: FontRole, patch: Partial<ThemeForm["fonts"][FontRole]>) =>
    setForm((f) => f && { ...f, fonts: { ...f.fonts, [role]: { ...f.fonts[role], ...patch } } });

  let content: ReactNode;
  if (loadError) {
    content = (
      <p role="alert" className="text-red-700">
        {loadError}
      </p>
    );
  } else if (!loaded || !form) {
    content = <p className="text-muted">Loading…</p>;
  } else {
    const faceOf = new Map(loaded.fontFiles.map((f) => [f.path, f.face]));
    content = (
      <section aria-labelledby="theme-heading">
        <div className="mb-6 flex items-center gap-3">
          <h1 id="theme-heading" className="font-serif text-2xl font-semibold">
            Theme
          </h1>
          {dirty && <span className="text-sm text-amber-700">● Unsaved</span>}
          <button
            onClick={() => save()}
            disabled={!dirty || saving}
            className="ml-auto rounded bg-ink px-4 py-1.5 text-sm text-white disabled:opacity-40"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
        <p className="mb-6 text-sm text-muted">
          Fonts and colours for the whole site, saved to the <code>theme</code> section of site.yml. Publish to make a
          change live. Anything left empty keeps the default.
        </p>
        {externalChange && !conflict && (
          <Banner>
            site.yml changed outside the Studio.{" "}
            <button onClick={reload} className="underline">
              Reload
            </button>{" "}
            to see the new version{dirty ? " (your unsaved edits will be lost)" : ""}.
          </Banner>
        )}
        {conflict && (
          <Banner>
            site.yml changed outside the Studio, so it wasn&apos;t saved.{" "}
            <button onClick={reload} className="underline">
              Reload
            </button>{" "}
            (lose your Studio edits) or{" "}
            <button onClick={() => save(true)} className="underline">
              Keep mine
            </button>{" "}
            (apply your theme to the new version).
          </Banner>
        )}
        {error && (
          <p role="alert" className="mb-4 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <fieldset disabled={saving} className="space-y-8">
            <div>
              <h2 className="mb-3 font-medium">Colours</h2>
              <div className="space-y-4">
                {COLOR_FIELDS.map(({ key, label, hint }) => {
                  const value = form.colors[key];
                  const shown = toHex6(value) ?? toHex6(defaultColors[key])!;
                  return (
                    <div key={key}>
                      <div className="flex items-center gap-3">
                        <input
                          type="color"
                          aria-label={`${label} colour picker`}
                          value={shown}
                          onChange={(e) => setColor(key, e.target.value)}
                          className="h-9 w-12 cursor-pointer rounded border border-neutral-300 bg-white"
                        />
                        <label className="flex-1">
                          <span className="block text-sm font-medium">{label} colour</span>
                          <input
                            className={INPUT}
                            value={value}
                            placeholder={`${defaultColors[key]} (default)`}
                            onChange={(e) => setColor(key, e.target.value)}
                          />
                        </label>
                        {value && (
                          <button onClick={() => setColor(key, "")} className="self-end pb-2 text-sm text-muted underline">
                            Use default
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted">{hint}</p>
                    </div>
                  );
                })}
              </div>
              {preview && preview.contrast < 4.5 && (
                <p role="status" className="mt-3 text-sm text-amber-800">
                  Text on this background has a contrast ratio of {preview.contrast}:1, below the 4.5:1 that keeps it easy
                  to read. You can still save it.
                </p>
              )}
            </div>
            <div>
              <h2 className="mb-1 font-medium">Fonts</h2>
              <p className="mb-3 text-xs text-muted">
                Pick font files from assets/ (.woff2, .woff, .ttf or .otf), for example downloaded from Google Fonts. A
                paid font needs a licence that allows web use.
              </p>
              <div className="space-y-6">
                {FONT_FIELDS.map(({ role, label, hint }) => {
                  const font = form.fonts[role];
                  const noBold = missingBold(font.files.map((f) => faceOf.get(f) ?? null));
                  return (
                    <div key={role}>
                      <label className="block">
                        <span className="block text-sm font-medium">{label}</span>
                        <input
                          className={INPUT}
                          value={font.name}
                          placeholder={`${defaultFonts[role]} (default)`}
                          onChange={(e) => setFont(role, { name: e.target.value })}
                        />
                      </label>
                      <p className="mt-1 text-xs text-muted">{hint} The name is the font&apos;s family name, as in CSS.</p>
                      {loaded.fontFiles.length === 0 ? (
                        <p className="mt-2 text-sm text-muted">No font files in assets/ yet.</p>
                      ) : (
                        <fieldset className="mt-2 space-y-1">
                          <legend className="sr-only">{label} files</legend>
                          {loaded.fontFiles.map((file) => (
                            <label key={file.path} className="flex items-baseline gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={font.files.includes(file.path)}
                                disabled={!file.face}
                                onChange={(e) =>
                                  setFont(role, {
                                    files: e.target.checked
                                      ? [...font.files, file.path]
                                      : font.files.filter((f) => f !== file.path),
                                  })
                                }
                              />
                              <span className="font-mono text-xs">{file.path}</span>
                              <span className="text-xs text-muted">{describeFace(file.face)}</span>
                            </label>
                          ))}
                        </fieldset>
                      )}
                      {noBold && (
                        <p className="mt-2 text-xs text-amber-800">
                          No bold file chosen: browsers will fake bold, which looks heavier and less even.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </fieldset>
          <div>
            <h2 className="mb-3 font-medium">Sample</h2>
            {previewError && (
              <p role="alert" className="mb-2 text-sm text-red-700">
                {previewError}
              </p>
            )}
            <ThemeSample css={preview?.css ?? ""} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      <Header>
        <GitStatus />
        <PublishButton
          beforePublish={
            dirty
              ? async () => window.confirm("The theme has unsaved changes. Save them and continue to publish?") && (await save())
              : undefined
          }
        />
      </Header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Tabs active="Site" />
        {content}
      </main>
    </>
  );
}
