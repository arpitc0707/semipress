"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FrontmatterField } from "@semipress/cli/lib";
import type { SeriesOption } from "@/lib/series";
import { api, ApiError } from "@/lib/client";
import { diffFrontmatter } from "@/lib/diff";
import { GitStatus } from "@/components/GitStatus";
import { Header } from "@/components/Header";
import { PublishButton } from "@/components/PublishButton";
import { DetailsForm } from "./DetailsForm";
import { useSuggestions } from "./suggestions";
import { fieldsToFillOnPublish } from "@/lib/publish-fill";
import { Preview } from "./Preview";
import { SplitPane } from "./SplitPane";
import { DeletePostButton } from "./DeletePostButton";
import { NewsletterDialog } from "./NewsletterDialog";
import { DiagramDialog, type DiagramTarget } from "./DiagramDialog";
import { diagramLineAt } from "@/lib/diagram-text";
import { Tooltip } from "@/components/Tooltip";
import { countWords } from "@/lib/word-count";
import { useSaveShortcut, useSaveShortcutLabel } from "@/components/useSaveShortcut";
import { BANNER_BUTTON } from "@/lib/ui";
import { Loading } from "@/components/Loading";

// Secondary actions in the editor's bar: quiet until hovered.
const TOOL_BUTTON =
  "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-ink/80 transition-colors hover:bg-ink/[0.06] hover:text-ink disabled:pointer-events-none disabled:opacity-35";

// The status saved in the file (not unsaved edits): what Update site would send.
function StatusBadge({ status }: { status: string }) {
  const published = status === "published";
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs ${published ? "text-green-800" : "text-muted"}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${published ? "bg-green-600" : "bg-ink/30"}`} aria-hidden="true" />
      {published ? "Published" : status === "scheduled" ? "Scheduled" : "Draft"}
    </span>
  );
}

type Loaded = { raw: string; hash: string; data: Record<string, unknown>; body: string };

function Banner({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="border-b border-amber-200/80 bg-amber-50 px-5 py-2 text-sm leading-relaxed text-amber-900">
      {children}
    </div>
  );
}

// Edits a post (posts/<folder>/post.md) or a page (pages/<folder>.md). Pages
// use the same editor without Delete, Suggest metadata or a subtitle.
export function PostEditor({
  folder,
  fields,
  seriesOptions,
  kind = "post",
}: {
  folder: string;
  fields: FrontmatterField[];
  seriesOptions: SeriesOption[];
  kind?: "post" | "page";
}) {
  const isPost = kind === "post";
  const router = useRouter();
  const apiBase = isPost ? "/api/posts" : "/api/pages";
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [data, setData] = useState<Record<string, unknown>>({});
  const [body, setBody] = useState("");
  const [tab, setTab] = useState<"details" | "write">("write");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [externalChange, setExternalChange] = useState(false);
  const [newsletterOpen, setNewsletterOpen] = useState(false);
  // The body text box's selection, for Make diagram / Refine diagram.
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [diagramTarget, setDiagramTarget] = useState<DiagramTarget | null>(null);
  const [previewRefresh, setPreviewRefresh] = useState(0);

  const baselineHash = useRef<string | null>(null);

  // The saved theme from site.yml, so the preview matches the live site. A
  // theme that can't be built (say, a missing font file) is left out here; the
  // Site tab shows the error.
  const [themeCss, setThemeCss] = useState<string | null>(null);
  useEffect(() => {
    api<{ css: string }>("/api/site/preview", { method: "POST", body: "{}" })
      .then((r) => setThemeCss(r.css))
      .catch(() => setThemeCss(""));
  }, []);

  const loadSeq = useRef(0);
  // `fresh` loads always replace the editor (Reload, after a save). Otherwise
  // a load of the same unchanged file is ignored, so a duplicate request
  // (React runs mount effects twice in development) can't wipe your typing.
  const load = useCallback(async (fresh = true) => {
    const mine = ++loadSeq.current;
    const r = await api<Loaded>(`${apiBase}/${folder}`);
    if (mine !== loadSeq.current) return;
    if (!fresh && baselineHash.current === r.hash) return;
    baselineHash.current = r.hash;
    setLoaded(r);
    setData(r.data);
    setBody(r.body);
    setConflict(false);
    setExternalChange(false);
    setError(null);
  }, [apiBase, folder]);

  useEffect(() => {
    load(false).catch((err) => setError(err.message));
  }, [load]);

  const changes = useMemo(() => (loaded ? diffFrontmatter(loaded.data, data) : {}), [loaded, data]);
  const words = useMemo(() => countWords(body), [body]);
  const dirty = !!loaded && (Object.keys(changes).length > 0 || body !== loaded.body);

  const reload = useCallback(() => {
    if (dirty && !window.confirm("Discard your unsaved edits and reload the file?")) return;
    load().catch((err) => setError(err.message));
  }, [dirty, load]);

  const setField = useCallback((name: string, value: unknown) => setData((d) => ({ ...d, [name]: value })), []);

  const suggestions = useSuggestions({ body, data, setData });
  // Editing a field yourself ends the chance to undo "Use all".
  const editField = (name: string, value: unknown) => {
    suggestions.clearUndo();
    setField(name, value);
    // Setting Status to Published fills empty Questions it answers and FAQ.
    if (isPost && name === "status") {
      const fields = fieldsToFillOnPublish(data.status, value, data);
      if (fields.length) void suggestions.fillOnPublish(fields, { ...data, status: value });
    }
  };

  const save = useCallback(
    async (force = false): Promise<boolean> => {
      if (!loaded) return false;
      setSaving(true);
      setError(null);
      try {
        const r = await api<{ hash: string; folder?: string; rename?: { status: string; message?: string } }>(`${apiBase}/${folder}`, {
          method: "PUT",
          body: JSON.stringify({ baseRaw: loaded.raw, changes, body, force }),
        });
        if (r.folder && r.folder !== folder) {
          // A new slug renamed the file: open it at its new address.
          window.dispatchEvent(new Event("studio:git-changed"));
          if (r.rename?.status === "failed") window.alert(`The ${kind} was renamed, but committing the rename failed: ${r.rename.message}`);
          baselineHash.current = r.hash;
          router.replace(`${isPost ? "/posts" : "/pages"}/${r.folder}`);
          return true;
        }
        await load();
        suggestions.clearUndo();
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) setConflict(true);
        else setError((err as Error).message);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [loaded, apiBase, folder, changes, body, load, suggestions, router, isPost, kind],
  );
  useSaveShortcut(dirty && !saving, () => void save());
  const shortcut = useSaveShortcutLabel();

  // Warn early when another editor (or Claude Code) changes the file.
  useEffect(() => {
    if (!loaded) return;
    const timer = setInterval(async () => {
      try {
        const startedWith = loaded.hash;
        const { hash } = await api<{ hash: string }>(`${apiBase}/${folder}?hashOnly=1`);
        // Ignore a response that began before the baseline changed (e.g. a save).
        if (baselineHash.current !== startedWith) return;
        if (hash !== startedWith) setExternalChange(true);
      } catch {
        // A failed check is retried on the next tick.
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [loaded, apiBase, folder]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  if (error && !loaded) {
    return (
      <p role="alert" className="p-6 text-red-700">
        {error}
      </p>
    );
  }
  if (!loaded)
    return (
      <div className="grid h-screen place-items-center">
        <Loading />
      </div>
    );

  const slug = typeof data.slug === "string" ? data.slug : "";
  const onDiagramLine = tab === "write" ? diagramLineAt(body, selection.start) : null;
  const hasSelection = tab === "write" && selection.end > selection.start && body.slice(selection.start, selection.end).trim() !== "";
  const openDiagram = () => {
    if (onDiagramLine) {
      setDiagramTarget({ kind: "refine", src: onDiagramLine.src, alt: onDiagramLine.alt, caption: onDiagramLine.caption, start: onDiagramLine.start, end: onDiagramLine.end });
    } else if (hasSelection) {
      setDiagramTarget({ kind: "new", selection: body.slice(selection.start, selection.end), at: selection.end });
    }
  };
  const savedSlug = typeof loaded.data.slug === "string" ? loaded.data.slug : "";
  const savedStatus = String(loaded.data.status ?? "draft");

  async function renameFolder() {
    if (dirty && !window.confirm("Save or discard your unsaved edits first? Renaming reloads the post and your unsaved edits will be lost.")) return;
    try {
      const r = await api<{ folder: string }>(`/api/posts/${folder}/rename`, { method: "POST", body: JSON.stringify({ to: savedSlug }) });
      window.dispatchEvent(new Event("studio:git-changed"));
      router.replace(`/posts/${r.folder}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="flex h-screen flex-col">
      <Header>
        <GitStatus />
        <PublishButton
          beforePublish={
            dirty
              ? async () => window.confirm(`This ${kind} has unsaved changes. Save them and continue to update the site?`) && (await save())
              : undefined
          }
        />
      </Header>
      <div className="flex h-12 items-center gap-3 border-b border-ink/10 px-5">
        <Link
          href={isPost ? "/" : "/pages"}
          onClick={(e) => {
            if (dirty && !window.confirm("You have unsaved changes. Leave anyway?")) e.preventDefault();
          }}
          className="shrink-0 rounded-md px-1.5 py-1 text-sm text-muted hover:bg-ink/[0.05] hover:text-ink"
        >
          {isPost ? "← Posts" : "← Pages"}
        </Link>
        <span className="h-4 w-px shrink-0 bg-ink/15" aria-hidden="true" />
        <span className="truncate font-serif text-[17px] font-semibold">{String(data.title ?? folder)}</span>
        {isPost && <StatusBadge status={String(loaded.data.status ?? "draft")} />}
        {dirty && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">● Unsaved</span>}
        <span className="shrink-0 text-[13px] text-muted tabular-nums" aria-live="polite">
          {words.toLocaleString("en-US")} {words === 1 ? "word" : "words"}
        </span>
        {/* Pushes the actions to the right. */}
        <span className="ml-auto" />
        {isPost && (
          <button type="button" onClick={() => setNewsletterOpen(true)} className={TOOL_BUTTON}>
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4">
              <rect x="2.5" y="4.5" width="15" height="11" rx="1.5" />
              <path d="M3 5.5l7 5.5 7-5.5" />
            </svg>
            Copy for newsletter
          </button>
        )}
        {isPost && (
          <Tooltip
            text={
              onDiagramLine
                ? "Revise this diagram with Claude Code, starting from its saved file."
                : hasSelection
                  ? "Draw a diagram of the selected text with Claude Code on your machine, in your house style."
                  : "Select text in the Write tab to diagram it, or put the cursor on a ::diagram line to refine that diagram."
            }
          >
            <button type="button" onClick={openDiagram} disabled={!onDiagramLine && !hasSelection} className={TOOL_BUTTON}>
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4">
                <rect x="2.5" y="3" width="6" height="5" rx="1" />
                <rect x="11.5" y="12" width="6" height="5" rx="1" />
                <path d="M5.5 8v6.5h6" />
              </svg>
              {onDiagramLine ? "Refine diagram" : "Make diagram"}
            </button>
          </Tooltip>
        )}
        <span className="h-4 w-px shrink-0 bg-ink/15" aria-hidden="true" />
        <DeletePostButton
          kind={kind}
          folder={folder}
          title={String(data.title ?? folder)}
          hash={loaded.hash}
          savedStatus={String(loaded.data.status ?? "draft")}
          dirty={dirty}
        />
        <button
          onClick={() => save()}
          disabled={!dirty || saving}
          className="shrink-0 rounded-md bg-ink px-4 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-ink/85 disabled:bg-ink/25 disabled:shadow-none"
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
      {externalChange && !conflict && (
        <Banner>
          This file changed outside the Studio.{" "}
          <button onClick={reload} className={BANNER_BUTTON}>
            Reload
          </button>{" "}
          to see the new version{dirty ? " (your unsaved edits will be lost)" : ""}.
        </Banner>
      )}
      {conflict && (
        <Banner>
          This file changed outside the Studio, so it wasn't saved.{" "}
          <button onClick={reload} className={BANNER_BUTTON}>
            Reload
          </button>{" "}
          (lose your Studio edits) or{" "}
          <button onClick={() => save(true)} className={BANNER_BUTTON}>
            Keep mine
          </button>{" "}
          (overwrite).
        </Banner>
      )}
      {isPost && savedSlug && savedSlug !== folder && (
        <Banner>
          The saved slug &quot;{savedSlug}&quot; doesn&apos;t match the folder name &quot;{folder}&quot;. The post publishes at /p/{savedSlug}.{" "}
          <button onClick={renameFolder} className={BANNER_BUTTON}>
            Rename folder to {savedSlug}
          </button>
        </Banner>
      )}
      {isPost && slug && slug !== savedSlug && savedSlug === folder && (
        <Banner>
          Saving renames this post&apos;s folder to posts/{slug}/.
          {savedStatus === "published" || savedStatus === "scheduled"
            ? ` Once you update the site, /p/${savedSlug} redirects to /p/${slug}.`
            : " The post isn't published, so no old address needs redirecting."}
        </Banner>
      )}
      {!isPost && slug && slug !== savedSlug && /^[a-z0-9-]+$/.test(slug) && (
        <Banner>
          Saving renames this page&apos;s file to pages/{slug}.md. Once you update the site, /{savedSlug} redirects to /{slug}.
        </Banner>
      )}
      {!isPost && savedSlug && savedSlug !== folder && slug === savedSlug && (
        <Banner>
          The slug &quot;{savedSlug}&quot; doesn&apos;t match the file name &quot;{folder}.md&quot;. The page publishes at /{savedSlug}. Change and save
          the slug to rename the file.
        </Banner>
      )}
      {error && (
        <p role="alert" className="px-6 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <SplitPane
        left={
        <>
          <div className="flex items-center gap-1 border-b px-5 py-2 text-sm" role="tablist">
            {(["details", "write"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`rounded-md px-2.5 py-1 transition-colors ${tab === t ? "bg-ink/[0.07] font-medium text-ink" : "text-muted hover:bg-ink/[0.04] hover:text-ink"}`}
              >
                {t === "details" ? "Details" : "Write"}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            <fieldset disabled={saving} className="contents">
            {tab === "details" ? (
              <DetailsForm
                fields={fields}
                data={data}
                onChange={editField}
                seriesOptions={seriesOptions}
                top={isPost ? suggestions.panel : undefined}
                renderAfterField={isPost ? suggestions.renderAfterField : undefined}
                aiNote={isPost ? suggestions.aiNote : undefined}
                aiOpen={isPost && suggestions.aiOpen}
              />
            ) : (
              <textarea
                aria-label={isPost ? "Post body (Markdown)" : "Page body (Markdown)"}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onSelect={(e) => setSelection({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })}
                spellCheck
                className="mx-auto block h-full min-h-[60vh] w-full max-w-[74ch] resize-none bg-transparent font-mono text-[13.5px] leading-[1.8] text-ink/90 outline-none selection:bg-accent/20"
              />
            )}
            </fieldset>
          </div>
        </>
        }
        right={<Preview title={String(data.title ?? "")} subtitle={isPost && typeof data.subtitle === "string" ? data.subtitle : ""} body={body} themeCss={themeCss} refresh={previewRefresh} folder={isPost ? folder : undefined} />}
      />
      {diagramTarget && (
        <DiagramDialog
          target={diagramTarget}
          title={String(data.title ?? "")}
          body={body}
          onApply={(next) => {
            setBody(next);
            setDiagramTarget(null);
            setPreviewRefresh((n) => n + 1);
          }}
          onClose={() => setDiagramTarget(null)}
        />
      )}
      {newsletterOpen && <NewsletterDialog folder={folder} dirty={dirty} onClose={() => setNewsletterOpen(false)} />}
    </div>
  );
}
