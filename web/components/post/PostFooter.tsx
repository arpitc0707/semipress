"use client";

import { useState } from "react";
import type { SeriesSiblingPost } from "@/lib/series";
import { Subscribe } from "@/components/Subscribe";

export function PostFooter({
  prev,
  next,
  slug,
  subscribeUrl,
}: {
  prev: SeriesSiblingPost | null;
  next: SeriesSiblingPost | null;
  slug: string;
  subscribeUrl: string | null;
}) {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const params = new URLSearchParams({
      utm_source: "share",
      utm_medium: "copy_link",
      utm_campaign: slug,
    });
    await navigator.clipboard.writeText(`${window.location.origin}/p/${slug}?${params}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <div className="mt-10 flex justify-center">
        <button
          type="button"
          onClick={handleShare}
          className="rounded border border-muted px-3 py-1.5 text-sm"
        >
          {copied ? "Copied!" : "Share"}
        </button>
      </div>
      <footer className="mt-10 border-t border-muted/30 pt-8">
        {(prev || next) && (
          <nav className="flex justify-between gap-4 text-sm">
            {prev ? (
              <a href={`/p/${prev.slug}`} className="text-accent">
                ← {prev.title}
              </a>
            ) : (
              <span />
            )}
            {next ? (
              <a href={`/p/${next.slug}`} className="text-accent">
                {next.title} →
              </a>
            ) : (
              <span />
            )}
          </nav>
        )}
        {subscribeUrl && (
          <div className={prev || next ? "mt-8" : undefined}>
            <Subscribe url={subscribeUrl} />
          </div>
        )}
      </footer>
    </>
  );
}
