"use client";

import { useEffect, useState } from "react";
import type { TocItem } from "@/lib/toc";
import type { SeriesSiblingPost } from "@/lib/series";
import { TableOfContents } from "./TableOfContents";
import { SeriesList } from "./SeriesList";

export function Sidebar({
  toc,
  siblings,
  currentSlug,
}: {
  toc: TocItem[];
  siblings: SeriesSiblingPost[];
  currentSlug: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener("semipress:open-series-sheet", handler);
    return () => window.removeEventListener("semipress:open-series-sheet", handler);
  }, []);

  const hasContent = toc.length > 0 || siblings.length > 0;
  if (!hasContent) return null;

  const content = (
    <>
      <TableOfContents items={toc} />
      <SeriesList siblings={siblings} currentSlug={currentSlug} />
    </>
  );

  return (
    <>
      <aside className="hidden w-56 xl:sticky xl:top-8 xl:block xl:justify-self-start">
        {content}
      </aside>
      <div className="xl:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded border border-muted px-3 py-1.5 text-sm"
        >
          Contents
        </button>
        {open && (
          <div
            className="fixed inset-0 z-50 bg-black/40"
            onClick={() => setOpen(false)}
          >
            <div
              className="absolute inset-x-0 bottom-0 max-h-[70vh] overflow-y-auto rounded-t-lg bg-paper p-6"
              onClick={(e) => {
                e.stopPropagation();
                if ((e.target as Element).closest("a")) {
                  setOpen(false);
                }
              }}
            >
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="mb-4 text-sm text-muted"
              >
                Close
              </button>
              {content}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
