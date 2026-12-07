"use client";

import { useEffect, useState } from "react";
import type { ColorKey, FontFace, FontRole } from "@semipress/cli/lib";
import { api } from "@/lib/client";
import { INPUT } from "@/lib/ui";
import { COLOR_FIELDS, describeFace, FONT_FIELDS, fromForm, missingBold, toHex6, type ThemeForm } from "@/lib/theme-form";
import { ThemeSample } from "./ThemeSample";

export type FontFileInfo = { path: string; face: FontFace | null };

// Colours and fonts, with a live sample of the unsaved choices. Saved with the
// rest of the Site tab.
export function ThemeSection({
  form,
  setForm,
  fontFiles,
  defaultColors,
  defaultFonts,
}: {
  form: ThemeForm;
  setForm: (update: (f: ThemeForm) => ThemeForm) => void;
  fontFiles: FontFileInfo[];
  defaultColors: Record<ColorKey, string>;
  defaultFonts: Record<FontRole, string>;
}) {
  const [preview, setPreview] = useState<{ css: string; contrast: number } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const themeJson = JSON.stringify(fromForm(form));

  // Rebuild the sample's CSS from the unsaved choices.
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      api<{ css: string; contrast: number }>("/api/site/preview", { method: "POST", body: JSON.stringify({ theme: JSON.parse(themeJson) }) })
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
  }, [themeJson]);

  const setColor = (key: ColorKey, value: string) => setForm((f) => ({ ...f, colors: { ...f.colors, [key]: value } }));
  const setFont = (role: FontRole, patch: Partial<ThemeForm["fonts"][FontRole]>) =>
    setForm((f) => ({ ...f, fonts: { ...f.fonts, [role]: { ...f.fonts[role], ...patch } } }));
  const faceOf = new Map(fontFiles.map((f) => [f.path, f.face]));

  return (
    <section aria-labelledby="theme-heading">
      <h2 id="theme-heading" className="mb-1 font-serif text-xl font-semibold">
        Theme
      </h2>
      <p className="mb-6 text-sm text-muted">Fonts and colours for the whole site. Anything left empty keeps the default.</p>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-8">
          <div>
            <h3 className="mb-3 font-medium">Colours</h3>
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
                        <button type="button" onClick={() => setColor(key, "")} className="self-end pb-2 text-sm text-muted underline">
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
                Text on this background has a contrast ratio of {preview.contrast}:1, below the 4.5:1 that keeps it easy to read. You
                can still save it.
              </p>
            )}
          </div>
          <div>
            <h3 className="mb-1 font-medium">Fonts</h3>
            <p className="mb-3 text-xs text-muted">
              Pick font files from assets/ (.woff2, .woff, .ttf or .otf), for example downloaded from Google Fonts. A paid font needs
              a licence that allows web use.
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
                    {fontFiles.length === 0 ? (
                      <p className="mt-2 text-sm text-muted">No font files in assets/ yet.</p>
                    ) : (
                      <fieldset className="mt-2 space-y-1">
                        <legend className="sr-only">{label} files</legend>
                        {fontFiles.map((file) => (
                          <label key={file.path} className="flex items-baseline gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={font.files.includes(file.path)}
                              disabled={!file.face}
                              onChange={(e) =>
                                setFont(role, {
                                  files: e.target.checked ? [...font.files, file.path] : font.files.filter((f) => f !== file.path),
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
                      <p className="mt-2 text-xs text-amber-800">No bold file chosen: browsers will fake bold, which looks heavier and less even.</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div>
          <h3 className="mb-3 font-medium">Sample</h3>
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
