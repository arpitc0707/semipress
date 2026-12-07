"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { FrontmatterField } from "@semipress/cli/lib";
import { diffFrontmatter } from "@/lib/diff";
import { INPUT } from "@/lib/ui";
import { GitStatus } from "@/components/GitStatus";
import { Header } from "@/components/Header";
import { PublishButton } from "@/components/PublishButton";
import { EditorTitle, FileBanners, useFileEditor, useUnsavedGuard } from "@/components/useFileEditor";

type Loaded = { raw: string; hash: string; data: Record<string, unknown> };

// Title and blurb of series/<name>.yml. The slug is shown but can't change:
// posts point at a series by its slug.
export function SeriesEditor({ name, fields }: { name: string; fields: FrontmatterField[] }) {
  const [data, setData] = useState<Record<string, unknown>>({});
  const editor = useFileEditor<Loaded>(`/api/series/${name}`, (r) => setData(r.data));
  const { loaded } = editor;
  const changes = useMemo(() => (loaded ? diffFrontmatter(loaded.data, data) : {}), [loaded, data]);
  const dirty = Object.keys(changes).length > 0;
  useUnsavedGuard(dirty);
  const save = (force = false) => editor.save({ changes }, force);
  const field = (n: string) => fields.find((f) => f.name === n);

  return (
    <>
      <Header>
        <GitStatus />
        <PublishButton
          beforePublish={dirty ? async () => window.confirm("This series has unsaved changes. Save them and continue to publish?") && (await save()) : undefined}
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
          <p className="mt-6 text-muted">Loading…</p>
        ) : (
          <div className="mt-4">
            <EditorTitle title={String(data.title || name)} dirty={dirty} saving={editor.saving} onSave={() => save()} />
            <FileBanners file={`series/${name}.yml`} dirty={dirty} editor={editor} onKeepMine={() => save(true)} />
            <fieldset disabled={editor.saving} className="space-y-5">
              <div>
                <span className="block text-sm font-medium">{field("slug")?.label}</span>
                <p className="mt-1 font-mono text-sm">{String(loaded.data.slug ?? "")}</p>
                <p className="mt-1 text-xs text-muted">{field("slug")?.description}</p>
              </div>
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
          </div>
        )}
      </main>
    </>
  );
}
