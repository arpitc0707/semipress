"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { PageSummary } from "@/lib/pages";
import { CreateDialog } from "@/components/CreateDialog";

const LINK_PLACES = [
  { value: "none", label: "Nothing" },
  { value: "nav", label: "Nav" },
  { value: "footer", label: "Footer" },
] as const;

export function PageList() {
  const [pages, setPages] = useState<PageSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [link, setLink] = useState<(typeof LINK_PLACES)[number]["value"]>("footer");

  useEffect(() => {
    api<{ pages: PageSummary[] }>("/api/pages")
      .then((r) => setPages(r.pages))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-serif text-2xl font-semibold">Pages</h1>
        <button onClick={() => setCreating(true)} className="rounded bg-accent px-4 py-2 text-sm font-medium text-white">
          New page
        </button>
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {pages === null && !error && <p className="text-muted">Loading…</p>}
      {pages?.length === 0 && <p className="text-muted">No pages yet. About, Privacy and Terms are common first pages.</p>}
      {pages && pages.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted">
            <tr>
              <th className="py-2">Title</th>
              <th>Address</th>
              <th>File</th>
            </tr>
          </thead>
          <tbody>
            {pages.map((p) => (
              <tr key={p.name} className="border-b hover:bg-neutral-50">
                <td className="py-2">
                  <Link href={`/pages/${p.name}`} className="font-medium hover:underline">
                    {p.title}
                  </Link>
                  {p.error && <span className="ml-2 text-xs text-red-700">{p.error}</span>}
                </td>
                <td className="font-mono text-xs">{p.slug ? `/${p.slug}` : "—"}</td>
                <td className="font-mono text-xs text-muted">pages/{p.name}.md</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {creating && (
        <CreateDialog
          label="New page"
          endpoint="/api/pages"
          openAt={(name) => `/pages/${name}`}
          address={(slug) => `/${slug}`}
          extraValues={{ link }}
          extra={
            <fieldset className="text-sm">
              <legend>Add a link in</legend>
              <div className="mt-1 flex gap-4">
                {LINK_PLACES.map((place) => (
                  <label key={place.value} className="flex items-center gap-1">
                    <input type="radio" name="link" checked={link === place.value} onChange={() => setLink(place.value)} />
                    {place.label}
                  </label>
                ))}
              </div>
              <span className="mt-1 block text-xs text-muted">Adds the page to the navbar or footer links in site.yml.</span>
            </fieldset>
          }
          onClose={() => setCreating(false)}
        />
      )}
    </section>
  );
}
