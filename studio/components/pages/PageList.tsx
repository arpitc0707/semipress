"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { PageSummary } from "@/lib/pages";
import { CreateDialog } from "@/components/CreateDialog";
import { ListHeader, ListRow, ListState, NEW_BUTTON } from "@/components/ListParts";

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
      <ListHeader
        title="Pages"
        count={pages?.length ?? null}
        noun={["page", "pages"]}
        action={
          <button onClick={() => setCreating(true)} className={NEW_BUTTON}>
            New page
          </button>
        }
      />
      <ListState
        error={error}
        loading={pages === null}
        empty={pages?.length === 0 ? "No pages yet. About, Privacy and Terms are common first pages." : null}
      />
      {pages && pages.length > 0 && (
        <ul className="border-t border-ink/10 pt-2">
          {pages.map((p) => (
            <ListRow
              key={p.name}
              href={`/pages/${p.name}`}
              title={p.title}
              details={p.description && <span>{p.description}</span>}
              hover={p.slug ? `/${p.slug}` : undefined}
              error={p.error}
            />
          ))}
        </ul>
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
