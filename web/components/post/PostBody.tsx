"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { mountWidgets } from "./widgets";

export function PostBody({ html }: { html: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const innerHtml = useMemo(() => ({ __html: html }), [html]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const unmountWidgets = mountWidgets(container);

    const images = Array.from(
      container.querySelectorAll<HTMLImageElement>("figure.diagram img"),
    );
    const handleImageClick = (event: Event) => {
      const img = event.currentTarget as HTMLImageElement;
      setLightboxSrc(img.src);
    };
    images.forEach((img) => {
      img.style.cursor = "zoom-in";
      img.addEventListener("click", handleImageClick);
    });

    const promptBlocks = Array.from(
      container.querySelectorAll<HTMLElement>("blockquote.prompt-block"),
    );
    const cleanupFns: Array<() => void> = [];
    promptBlocks.forEach((block) => {
      if (block.querySelector(".prompt-actions")) return;

      const promptText = Array.from(block.children)
        .slice(1)
        .map((el) => el.textContent ?? "")
        .join("\n\n")
        .trim();

      const actions = document.createElement("div");
      actions.className = "prompt-actions mt-3 flex gap-2";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.textContent = "Copy";
      copyBtn.className =
        "cursor-pointer rounded border border-muted px-3 py-1 text-sm hover:bg-ink/5";
      const handleCopy = () => {
        navigator.clipboard.writeText(promptText);
        copyBtn.textContent = "Copied!";
        window.setTimeout(() => {
          copyBtn.textContent = "Copy";
        }, 1500);
      };
      copyBtn.addEventListener("click", handleCopy);

      const runBtn = document.createElement("button");
      runBtn.type = "button";
      runBtn.textContent = "Run in Claude";
      runBtn.className =
        "cursor-pointer rounded border border-muted px-3 py-1 text-sm hover:bg-ink/5";
      const handleRun = () => {
        window.open(
          `https://claude.ai/new?q=${encodeURIComponent(promptText)}`,
          "_blank",
          "noopener,noreferrer",
        );
      };
      runBtn.addEventListener("click", handleRun);

      actions.appendChild(copyBtn);
      actions.appendChild(runBtn);
      block.appendChild(actions);

      cleanupFns.push(() => {
        copyBtn.removeEventListener("click", handleCopy);
        runBtn.removeEventListener("click", handleRun);
        actions.remove();
      });
    });

    return () => {
      unmountWidgets();
      images.forEach((img) => img.removeEventListener("click", handleImageClick));
      cleanupFns.forEach((fn) => fn());
    };
  }, [html]);

  return (
    <>
      <div
        ref={containerRef}
        className="prose prose-lg max-w-none prose-headings:font-serif prose-a:text-accent prose-a:no-underline hover:prose-a:underline prose-code:before:content-none prose-code:after:content-none"
        dangerouslySetInnerHTML={innerHtml}
      />
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-8"
          onClick={() => setLightboxSrc(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightboxSrc} alt="" className="max-h-full max-w-full" />
        </div>
      )}
    </>
  );
}
