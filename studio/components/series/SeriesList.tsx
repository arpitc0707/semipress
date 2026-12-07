"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { SeriesSummary } from "@/lib/series-file";
import { CreateDialog } from "@/components/CreateDialog";

export function SeriesList() {
  const [series, setSeries] = useState<SeriesSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api<{ series: SeriesSummary[] }>("/api/series")
      .then((r) => setSeries(r.series))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-serif text-2xl font-semibold">Series</h1>
        <button onClick={() => setCreating(true)} className="rounded bg-accent px-4 py-2 text-sm font-medium text-white">
          New series
        </button>
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {series === null && !error && <p className="text-muted">Loading…</p>}
      {series?.length === 0 && <p className="text-muted">No series yet.</p>}
      {series && series.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted">
            <tr>
              <th className="py-2">Title</th>
              <th>Slug</th>
              <th>Posts</th>
            </tr>
          </thead>
          <tbody>
            {series.map((s) => (
              <tr key={s.name} className="border-b hover:bg-neutral-50">
                <td className="py-2">
                  <Link href={`/series/${s.name}`} className="font-medium hover:underline">
                    {s.title}
                  </Link>
                  {s.error && <span className="ml-2 text-xs text-red-700">{s.error}</span>}
                </td>
                <td className="font-mono text-xs">{s.slug}</td>
                <td>{s.posts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {creating && (
        <CreateDialog
          label="New series"
          endpoint="/api/series"
          openAt={(name) => `/series/${name}`}
          address={(slug) => `/series/${slug}`}
          onClose={() => setCreating(false)}
        />
      )}
    </section>
  );
}
