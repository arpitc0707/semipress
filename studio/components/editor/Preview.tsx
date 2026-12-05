"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/client";

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// A sandboxed frame is cross-site, so the browser withholds the Studio's
// SameSite=Strict cookie from its image requests and the middleware would
// refuse them. The parent fetches each diagram with its own cookie and hands
// the frame a data: URL instead.
const DIAGRAM_SRC = /(src=")(\/api\/diagram\?[^"]+)(")/g;
// Short-lived, so a redrawn diagram shows up within a few seconds without
// refetching the PNG on every keystroke.
const CACHE_MS = 5_000;
const diagramCache = new Map<string, { dataUrl: string; at: number }>();

async function diagramDataUrl(url: string): Promise<string> {
  const unescaped = url.replace(/&amp;/g, "&");
  const cached = diagramCache.get(unescaped);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.dataUrl;
  const response = await fetch(unescaped);
  if (!response.ok) return url;
  const blob = await response.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  diagramCache.set(unescaped, { dataUrl, at: Date.now() });
  return dataUrl;
}

async function inlineDiagrams(html: string): Promise<string> {
  const urls = [...new Set([...html.matchAll(DIAGRAM_SRC)].map((m) => m[2]))];
  const resolved = new Map<string, string>();
  await Promise.all(urls.map(async (u) => resolved.set(u, await diagramDataUrl(u).catch(() => u))));
  return html.replace(DIAGRAM_SRC, (_m, a, url, b) => `${a}${resolved.get(url) ?? url}${b}`);
}

export function Preview({ title, subtitle, body }: { title: string; subtitle: string; body: string }) {
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);

  const seq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(async () => {
      const mine = ++seq.current;
      try {
        const r = await api<{ html: string }>("/api/preview", { method: "POST", body: JSON.stringify({ body }) });
        if (mine !== seq.current) return;
        const inlined = await inlineDiagrams(r.html);
        if (mine !== seq.current) return;
        setHtml(inlined);
        setError(null);
      } catch (err) {
        if (mine !== seq.current) return;
        setError((err as Error).message);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [body]);

  // Post HTML may contain raw HTML, so it never runs at the Studio's origin:
  // the sandbox has no allow-scripts and no allow-same-origin, which makes the
  // frame an opaque origin that cannot script or read the Studio.
  const [styles, setStyles] = useState<string | null>(null);
  useEffect(() => {
    setStyles(
      Array.from(document.querySelectorAll("link[rel=stylesheet], style"))
        .map((node) => node.outerHTML)
        .join("\n"),
    );
  }, []);

  const srcDoc = useMemo(
    () =>
      styles === null
        ? ""
        : `<!doctype html><html><head><meta charset="utf-8"><base href="${window.location.origin}/">${styles}</head>` +
      `<body class="bg-paper p-6"><article class="mx-auto max-w-[680px]">` +
      `<h1 class="font-serif text-4xl font-semibold leading-tight">${escapeHtml(title || "Untitled")}</h1>` +
      (subtitle ? `<p class="mt-3 text-xl text-muted">${escapeHtml(subtitle)}</p>` : "") +
      `<div class="prose prose-lg mt-8 max-w-none prose-headings:font-serif prose-a:text-accent prose-a:no-underline hover:prose-a:underline prose-code:before:content-none prose-code:after:content-none">${html}</div>` +
      `</article></body></html>`,
    [styles, title, subtitle, html],
  );

  return (
    <div className="flex h-full min-h-[24rem] flex-col">
      {error && (
        <p role="alert" className="mb-2 text-sm text-red-700">
          Preview failed: {error}
        </p>
      )}
      <iframe title="Preview" aria-label="Preview" sandbox="" srcDoc={srcDoc} className="w-full flex-1 border-0" />
    </div>
  );
}
