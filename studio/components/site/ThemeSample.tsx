"use client";

import { useEffect, useState } from "react";
import { pageStyles } from "@/components/editor/Preview";

// A sample heading, paragraph, link, quote and caption in the site's styles
// plus the theme being edited. Same sandbox as the post preview: no scripts.
const SAMPLE =
  `<article class="mx-auto max-w-[720px]">` +
  `<h1 class="font-serif text-4xl font-semibold leading-tight">A heading in your heading font</h1>` +
  `<p class="mt-3 text-xl text-muted">A subtitle in the muted colour</p>` +
  `<div class="prose prose-lg mt-6 max-w-none prose-headings:font-serif prose-a:text-accent prose-a:no-underline hover:prose-a:underline">` +
  `<p>Body text sits here, with <strong>bold words</strong>, <em>italic words</em> and <a href="#">a link in the accent colour</a>.</p>` +
  `<h2>A section heading</h2>` +
  `<blockquote><p>A quote, with the accent along its edge.</p></blockquote>` +
  `<figure class="diagram"><figcaption>A caption in the muted colour.</figcaption></figure>` +
  `</div></article>`;

export function ThemeSample({ css }: { css: string }) {
  const [page, setPage] = useState<{ styles: string; htmlClass: string } | null>(null);
  useEffect(() => {
    setPage(pageStyles());
  }, []);
  if (page === null) return null;
  const { styles, htmlClass } = page;
  const srcDoc =
    `<!doctype html><html class="${htmlClass}"><head><meta charset="utf-8"><base href="${window.location.origin}/" target="_blank">${styles}` +
    `<style>${css.replace(/</g, "\\3c ")}</style></head><body class="bg-paper text-ink font-sans p-6">${SAMPLE}</body></html>`;
  return (
    <iframe
      title="Theme sample"
      sandbox="allow-same-origin"
      srcDoc={srcDoc}
      className="h-[30rem] w-full rounded border border-neutral-200 bg-white"
    />
  );
}
