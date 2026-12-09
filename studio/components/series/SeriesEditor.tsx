"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/client";
import type { FrontmatterField } from "@semipress/cli/lib";
import { diffFrontmatter } from "@/lib/diff";
import { INPUT } from "@/lib/ui";
import { GitStatus } from "@/components/GitStatus";
import { Header } from "@/components/Header";
import { PublishButton } from "@/components/PublishButton";
import { EditorTitle, FileBanners, useFileEditor, useUnsavedGuard } from "@/components/useFileEditor";
import { Loading } from "@/components/Loading";

type Loaded = { raw: string; hash: string; data: Record<string, unknown>; posts: string[] };
type SaveResponse = { folder?: string; rename?: { status: string; message?: string }; posts?: string[] };

// Slug, title and blurb of series/<name>.yml. Changing the slug renames the
// file and rewrites `series:` in its posts, in one commit.
export function SeriesEditor({ name, fields }: { name: string; fields: FrontmatterField[] }) {
  const [data, setData] = useState<Record<string, unknown>>({});
  const editor = useFileEditor<Loaded>(`/api/series/${name}`, (r) => setData(r.data));
  const { loaded } = editor;
  const changes = useMemo(() => (loaded ? diffFrontmatter(loaded.data, data) : {}), [loaded, data]);
  const dirty = Object.keys(changes).length > 0;
  useUnsavedGuard(dirty);
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const save = (force = false) =>
    editor.save({ changes }, force, (r) => {
      const res = r as SaveResponse;
      if (res.rename?.status === "failed") window.alert(`The series was renamed, but committing failed: ${res.rename.message}`);
      if (res.folder && res.folder !== name) {
        router.replace(`/series/${res.folder}`);
        return true;
      }
      return false;
    });
  const savedSlug = String(loaded?.data.slug ?? "");
  const slug = typeof data.slug === "string" ? data.slug : "";
  const posts = loaded?.posts ?? [];

  async function remove() {
    if (!loaded) return;
    if (!window.confirm(`Delete series/${name}.yml? It stays on the site until you next choose Update site, which removes it.`)) return;
    setDeleting(true);
    try {
      await api(`/api/series/${name}`, { method: "DELETE", body: JSON.stringify({ hash: loaded.hash }) });
      window.dispatchEvent(new Event("studio:git-changed"));
      router.push("/series");
    } catch (err) {
      window.alert((err as Error).message);
      setDeleting(false);
    }
  }
  const field = (n: string) => fields.find((f) => f.name === n);

  return (
    <>
      <Header>
        <GitStatus />
        <PublishButton
          beforePublish={dirty ? async () => window.confirm("This series has unsaved changes. Save them and continue to update the site?") && (await save()) : undefined}
        />
      </Header>
      <main className="mx-auto max-w-2xl px-6 py-8">
        <Link
          href="/series"
          onClick={(e) => {
            if (dirty && !window.confirm("You have unsaved changes. Leave anyway?")) e.preventDefault();
          }}
          className="text-sm text-muted"
        >
          ← Series
        </Link>
        {editor.loadError ? (
          <p role="alert" className="mt-6 text-red-700">
            {editor.loadError}
          </p>
        ) : !loaded ? (
          <Loading className="mt-6" />
        ) : (
          <div className="mt-4">
            <EditorTitle title={String(data.title || name)} dirty={dirty} saving={editor.saving} onSave={() => save()} />
            <FileBanners file={`series/${name}.yml`} dirty={dirty} editor={editor} onKeepMine={() => save(true)} />
            <fieldset disabled={editor.saving} className="space-y-5">
              <label className="block">
                <span className="block text-sm font-medium">{field("slug")?.label}</span>
                <input
                  className={`mt-1 font-mono ${INPUT}`}
                  value={slug}
                  onChange={(e) => setData((d) => ({ ...d, slug: e.target.value }))}
                />
                <span className="mt-1 block text-xs text-muted">{field("slug")?.description}</span>
              </label>
              {slug && slug !== savedSlug && (
                <p role="status" className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  Saving renames series/{name}.yml to series/{slug}.yml
                  {posts.length ? ` and changes the series of ${posts.length === 1 ? "this post" : `these ${posts.length} posts`}: ${posts.join(", ")}` : ""}
                  , in one commit. Once you update the site, /series/{savedSlug} redirects to /series/{slug}.
                </p>
              )}
              {(["title", "blurb"] as const).map((key) => (
                <label key={key} className="block">
                  <span className="block text-sm font-medium">{field(key)?.label}</span>
                  <input
                    className={`mt-1 ${INPUT}`}
                    value={typeof data[key] === "string" ? (data[key] as string) : ""}
                    onChange={(e) => setData((d) => ({ ...d, [key]: e.target.value }))}
                  />
                  <span className="mt-1 block text-xs text-muted">{field(key)?.description}</span>
                </label>
              ))}
            </fieldset>
            <div className="mt-8 border-t pt-4 text-sm">
              {posts.length ? (
                <p className="text-muted">
                  To delete this series, first move its posts to another series or out of it: {posts.join(", ")}.
                </p>
              ) : (
                <button onClick={remove} disabled={deleting || dirty} className="text-red-700 hover:underline disabled:opacity-40">
                  {deleting ? "Deleting…" : "Delete series"}
                </button>
              )}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
