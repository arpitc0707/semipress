"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/lib/client";
import { slugify } from "@/lib/slug";
import { INPUT } from "@/lib/ui";

// "New page" and "New series": a title, a slug suggested from it, and any
// extra fields; POSTs to `endpoint` and opens the new item.
export function CreateDialog({
  label,
  endpoint,
  openAt,
  address,
  extra,
  extraValues,
  onClose,
}: {
  label: string; // "New page"
  endpoint: string; // "/api/pages"
  openAt: (name: string) => string;
  address: (slug: string) => string; // what the slug becomes on the site
  extra?: ReactNode;
  extraValues?: Record<string, unknown>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const effectiveSlug = slugEdited ? slug : slugify(title);

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { name } = await api<{ name: string }>(endpoint, {
        method: "POST",
        body: JSON.stringify({ title, slug: effectiveSlug, ...extraValues }),
      });
      window.dispatchEvent(new Event("studio:git-changed"));
      router.push(openAt(name));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-ink/25 backdrop-blur-[2px]" role="dialog" aria-label={label}>
      <form onSubmit={create} className="w-full max-w-md space-y-4 rounded-xl bg-paper p-6 shadow-2xl ring-1 ring-ink/10">
        <h2 className="text-lg font-semibold tracking-tight">{label}</h2>
        <label className="block text-sm">
          Title
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className={`mt-1 ${INPUT}`} />
        </label>
        <label className="block text-sm">
          Slug
          <input
            value={effectiveSlug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value);
            }}
            className={`mt-1 font-mono ${INPUT}`}
          />
          <span className="mt-1 block text-xs text-muted">Its address: {address(effectiveSlug || "…")}</span>
        </label>
        {extra}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm text-ink/80 hover:bg-ink/[0.06]">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !title.trim() || !effectiveSlug}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-accent/90 disabled:opacity-50"
          >
            Create
          </button>
        </div>
      </form>
    </div>
  );
}
