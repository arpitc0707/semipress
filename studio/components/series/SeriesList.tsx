"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { SeriesSummary } from "@/lib/series-file";
import { CreateDialog } from "@/components/CreateDialog";
import { ListHeader, ListRow, ListState, NEW_BUTTON } from "@/components/ListParts";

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
      <ListHeader
        title="Series"
        count={series?.length ?? null}
        noun={["series", "series"]}
        action={
          <button onClick={() => setCreating(true)} className={NEW_BUTTON}>
            New series
          </button>
        }
      />
      <ListState
        error={error}
        loading={series === null}
        empty={series?.length === 0 ? "No series yet. A series groups posts into numbered parts." : null}
      />
      {series && series.length > 0 && (
        <ul className="border-t border-ink/10 pt-2">
          {series.map((s) => (
            <ListRow
              key={s.name}
              href={`/series/${s.name}`}
              title={s.title}
              details={s.blurb && <span>{s.blurb}</span>}
              hover={s.slug ? `/series/${s.slug}` : undefined}
              error={s.error}
              aside={s.posts === 1 ? "1 post" : `${s.posts} posts`}
            />
          ))}
        </ul>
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
