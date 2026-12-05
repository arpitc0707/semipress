"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";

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
        setHtml(r.html);
        setError(null);
      } catch (err) {
        if (mine !== seq.current) return;
        setError((err as Error).message);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [body]);

  return (
    <article className="mx-auto max-w-[680px]" aria-label="Preview">
      <h1 className="font-serif text-4xl font-semibold leading-tight">{title || "Untitled"}</h1>
      {subtitle && <p className="mt-3 text-xl text-muted">{subtitle}</p>}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          Preview failed: {error}
        </p>
      )}
      <div
        className="prose prose-lg mt-8 max-w-none prose-headings:font-serif prose-a:text-accent prose-a:no-underline hover:prose-a:underline prose-code:before:content-none prose-code:after:content-none"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </article>
  );
}
