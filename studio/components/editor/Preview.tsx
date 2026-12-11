"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Post HTML may contain raw HTML, so it renders in a frame sandboxed without
// `allow-scripts`: no script, inline handler or javascript: URL in a post can
// ever run. `allow-same-origin` (safe without scripts) lets the frame's
// diagram images carry the Studio's cookie, and lets the Studio update the
// frame in place, so text shows at once, each diagram appears when it's
// rendered, and typing doesn't reload the frame or lose its scroll position.
const SANDBOX = "allow-same-origin";

// Replaces only the top-level blocks that changed: it keeps the unchanged run
// at the start and at the end and swaps the middle. Editing one paragraph
// leaves every diagram <img> alone, so nothing reloads or shifts.
export function patchChildren(container: Element, html: string): void {
  const template = container.ownerDocument.createElement("template");
  template.innerHTML = html;
  const next = Array.from(template.content.childNodes);
  const prev = Array.from(container.childNodes);
  let start = 0;
  while (start < prev.length && start < next.length && prev[start].isEqualNode(next[start])) start++;
  let endPrev = prev.length;
  let endNext = next.length;
  while (endPrev > start && endNext > start && prev[endPrev - 1].isEqualNode(next[endNext - 1])) {
    endPrev--;
    endNext--;
  }
  const anchor = prev[endPrev] ?? null;
  for (const node of prev.slice(start, endPrev)) node.remove();
  for (const node of next.slice(start, endNext)) container.insertBefore(node, anchor);
}

// The Studio page's stylesheets, and the classes on its <html> that define the
// built-in font variables (--font-inter, --font-source-serif), for copying
// into a preview frame.
export function pageStyles(): { styles: string; htmlClass: string } {
  return {
    styles: Array.from(document.querySelectorAll("link[rel=stylesheet], style"))
      .map((node) => node.outerHTML)
      .join("\n"),
    htmlClass: document.documentElement.className.replace(/"/g, ""),
  };
}

function shell({ styles, htmlClass }: { styles: string; htmlClass: string }, themeCss: string): string {
  return (
    // target="_blank": a clicked link would open a popup, which the sandbox
    // blocks, instead of navigating the preview away.
    `<!doctype html><html class="${htmlClass}"><head><meta charset="utf-8"><base href="${window.location.origin}/" target="_blank">${styles}` +
    `<style>${themeCss.replace(/</g, "\\3c ")}</style></head>` +
    `<body class="bg-paper p-6"><article class="mx-auto max-w-[720px]">` +
    `<h1 id="title" class="font-serif text-4xl font-semibold leading-tight"></h1>` +
    `<p id="subtitle" class="mt-3 text-xl text-muted"></p>` +
    `<div id="content" class="prose prose-lg mt-8 max-w-none prose-headings:font-serif prose-a:text-accent prose-a:no-underline hover:prose-a:underline prose-code:before:content-none prose-code:after:content-none"></div>` +
    `</article></body></html>`
  );
}

// `refresh` re-renders even when the body is unchanged (a diagram file was
// just saved).
export function Preview({
  title,
  subtitle,
  body,
  themeCss,
  refresh = 0,
  folder,
}: {
  title: string;
  subtitle: string;
  body: string;
  themeCss: string | null;
  refresh?: number;
  /** The post's folder, so images stored next to it show before publishing. */
  folder?: string;
}) {
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(async () => {
      const mine = ++seq.current;
      try {
        const r = await api<{ html: string }>("/api/preview", { method: "POST", body: JSON.stringify({ body, folder }) });
        if (mine !== seq.current) return;
        setHtml(r.html);
        setError(null);
      } catch (err) {
        if (mine !== seq.current) return;
        setError((err as Error).message);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [body, refresh, folder]);

  // The frame's document is built once the theme is known, with the site's
  // CSS and the theme from site.yml copied in.
  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  useEffect(() => {
    if (themeCss !== null) setSrcDoc(shell(pageStyles(), themeCss));
  }, [themeCss]);

  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);

  const fill = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const content = doc?.getElementById("content");
    if (!doc || !content) return;
    doc.getElementById("title")!.textContent = title || "Untitled";
    const sub = doc.getElementById("subtitle")!;
    sub.textContent = subtitle;
    sub.hidden = !subtitle;
    patchChildren(content, html);
  }, [title, subtitle, html]);

  useEffect(() => {
    if (ready) fill();
  }, [ready, fill]);

  return (
    <div className="flex h-full min-h-[24rem] flex-col">
      {error && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          Preview failed: {error}
        </p>
      )}
      {srcDoc !== null && (
        <iframe
          ref={frame}
          title="Preview"
          aria-label="Preview"
          sandbox={SANDBOX}
          srcDoc={srcDoc}
          onLoad={() => setReady(true)}
          className="w-full flex-1 border-0"
        />
      )}
    </div>
  );
}
