"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { highlightCss, OFF_PAGE_FIELDS, sitePreviewHtml } from "@/lib/site-preview";
import { pageStyles } from "@/components/editor/Preview";

// Where each Site setting shows up, updated as you type. The frame is built
// once; later changes rewrite its body in place (no reload, no flicker).
export function SitePreview({ data, focused, themeCss }: { data: Record<string, unknown>; focused: string | null; themeCss: string }) {
  const [bioHtml, setBioHtml] = useState("");
  const bio = typeof data.creator_bio === "string" ? data.creator_bio : "";

  // The creator bio is Markdown; render it the way publishing does.
  useEffect(() => {
    if (!bio.trim()) {
      setBioHtml("");
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      api<{ html: string }>("/api/preview", { method: "POST", body: JSON.stringify({ body: bio }) })
        .then((r) => !stale && setBioHtml(r.html))
        .catch(() => {});
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [bio]);

  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  useEffect(() => {
    const { styles, htmlClass } = pageStyles();
    setSrcDoc(
      `<!doctype html><html class="${htmlClass}"><head><meta charset="utf-8">${styles}` +
        `<style id="theme"></style><style id="highlight"></style></head><body class="bg-paper text-ink font-sans"></body></html>`,
    );
  }, []);

  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!ready || !doc?.body) return;
    doc.getElementById("theme")!.textContent = themeCss;
    doc.getElementById("highlight")!.textContent = highlightCss(focused);
    doc.body.innerHTML = sitePreviewHtml(data, bioHtml);
    doc.querySelector(`[data-field="${focused}"]`)?.scrollIntoView({ block: "nearest" });
  }, [ready, data, bioHtml, themeCss, focused]);

  const note = focused ? OFF_PAGE_FIELDS[focused] : undefined;
  return (
    <div>
      <p className="mb-2 text-sm font-medium">Preview</p>
      {note && (
        <p role="status" className="mb-2 rounded bg-neutral-100 px-3 py-2 text-xs text-muted">
          {note}
        </p>
      )}
      {srcDoc !== null && (
        <iframe
          ref={frame}
          title="Site preview"
          sandbox="allow-same-origin"
          srcDoc={srcDoc}
          onLoad={() => setReady(true)}
          className="h-[34rem] w-full rounded border border-neutral-200 bg-white"
        />
      )}
    </div>
  );
}
