"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/client";
import { useSaveShortcut, useSaveShortcutLabel } from "./useSaveShortcut";
import { BANNER_BUTTON } from "@/lib/ui";

type Base = { raw: string; hash: string };

// Loading, saving and change-detection for a form that edits one file through
// `url` (GET returns at least { raw, hash }; PUT takes { baseRaw, ...body, force }).
export function useFileEditor<T extends Base>(url: string, onLoad: (loaded: T) => void) {
  const [loaded, setLoaded] = useState<T | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [externalChange, setExternalChange] = useState(false);
  const baselineHash = useRef<string | null>(null);
  const onLoadRef = useRef(onLoad);
  onLoadRef.current = onLoad;

  const loadSeq = useRef(0);

  // `fresh` loads always replace the form (Reload, after a save). Otherwise a
  // load of the same unchanged file is ignored, so a duplicate request (React
  // runs mount effects twice in development) can't wipe what you've typed.
  const load = useCallback(
    async (fresh = true) => {
      const mine = ++loadSeq.current;
      const r = await api<T>(url);
      if (mine !== loadSeq.current) return; // a newer load is on its way
      if (!fresh && baselineHash.current === r.hash) return;
      baselineHash.current = r.hash;
      setLoaded(r);
      onLoadRef.current(r);
      setConflict(false);
      setExternalChange(false);
      setError(null);
    },
    [url],
  );

  useEffect(() => {
    load(false).catch((err) => setLoadError(err.message));
  }, [load]);

  const save = useCallback(
    // `moved` sees the response; returning true means the file moved (renamed)
    // and the caller navigates, so there's nothing to reload here.
    async (body: Record<string, unknown>, force = false, moved?: (response: unknown) => boolean): Promise<boolean> => {
      if (!loaded) return false;
      setSaving(true);
      setError(null);
      try {
        const response = await api(url, { method: "PUT", body: JSON.stringify({ baseRaw: loaded.raw, ...body, force }) });
        if (moved?.(response)) {
          window.dispatchEvent(new Event("studio:git-changed"));
          return true;
        }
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
    [loaded, url, load],
  );

  const reload = useCallback(
    (dirty: boolean) => {
      if (dirty && !window.confirm("Discard your unsaved edits and reload the file?")) return;
      load().catch((err) => setError(err.message));
    },
    [load],
  );

  // Warn early when the file changes outside the Studio.
  useEffect(() => {
    if (!loaded) return;
    const timer = setInterval(async () => {
      try {
        const startedWith = loaded.hash;
        const { hash } = await api<{ hash: string }>(`${url}?hashOnly=1`);
        if (baselineHash.current !== startedWith) return;
        if (hash !== startedWith) setExternalChange(true);
      } catch {
        // Retried on the next tick.
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [loaded, url]);

  return { loaded, loadError, error, saving, conflict, externalChange, save, reload };
}

// Asks before leaving the page with unsaved edits.
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
}

function Banner({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="mb-4 rounded-lg border border-amber-200/80 bg-amber-50 px-4 py-2.5 text-sm leading-relaxed text-amber-900">
      {children}
    </div>
  );
}

// The "changed outside the Studio" messages, the same on every editor.
export function FileBanners({
  file,
  dirty,
  editor,
  onKeepMine,
}: {
  file: string;
  dirty: boolean;
  editor: { conflict: boolean; externalChange: boolean; error: string | null; reload: (dirty: boolean) => void };
  onKeepMine: () => void;
}) {
  return (
    <>
      {editor.externalChange && !editor.conflict && (
        <Banner>
          {file} changed outside the Studio.{" "}
          <button onClick={() => editor.reload(dirty)} className={BANNER_BUTTON}>
            Reload
          </button>{" "}
          to see the new version{dirty ? " (your unsaved edits will be lost)" : ""}.
        </Banner>
      )}
      {editor.conflict && (
        <Banner>
          {file} changed outside the Studio, so it wasn&apos;t saved.{" "}
          <button onClick={() => editor.reload(false)} className={BANNER_BUTTON}>
            Reload
          </button>{" "}
          (lose your Studio edits) or{" "}
          <button onClick={onKeepMine} className={BANNER_BUTTON}>
            Keep mine
          </button>{" "}
          (apply your edits to the new version).
        </Banner>
      )}
      {editor.error && (
        <p role="alert" className="mb-4 text-sm text-red-700">
          {editor.error}
        </p>
      )}
    </>
  );
}

// The title row: heading, Unsaved marker and Save button.
export function EditorTitle({ title, dirty, saving, onSave }: { title: string; dirty: boolean; saving: boolean; onSave: () => void }) {
  useSaveShortcut(dirty && !saving, onSave);
  const shortcut = useSaveShortcutLabel();
  return (
    <div className="mb-6 flex items-center gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {dirty && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">● Unsaved</span>}
      <button
        onClick={onSave}
        disabled={!dirty || saving}
        className="ml-auto rounded-md bg-ink px-4 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-ink/85 disabled:bg-ink/25 disabled:shadow-none"
      >
        {saving ? "Saving…" : (
          <>
            Save
            <kbd aria-hidden="true" className="ml-2 font-sans text-xs font-normal opacity-60">
              {shortcut}
            </kbd>
          </>
        )}
      </button>
    </div>
  );
}
