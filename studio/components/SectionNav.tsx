"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  { href: "/", label: "Posts", match: (p: string) => p === "/" || p.startsWith("/posts") },
  { href: "/pages", label: "Pages", match: (p: string) => p.startsWith("/pages") },
  { href: "/series", label: "Series", match: (p: string) => p.startsWith("/series") },
  { href: "/site", label: "Site", match: (p: string) => p.startsWith("/site") },
] as const;

// The Studio's top-level sections, in the header on every screen.
export function SectionNav() {
  const pathname = usePathname() ?? "/";
  const [panels, setPanels] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    fetch("/api/ext")
      .then((res) => (res.ok ? res.json() : { panels: [] }))
      .then((body) => setPanels(body.panels ?? []))
      .catch(() => setPanels([]));
  }, []);
  const sections = [
    ...SECTIONS,
    ...panels.map((p) => ({ href: `/ext/${p.id}`, label: p.label, match: (path: string) => path.startsWith(`/ext/${p.id}`) })),
  ];
  return (
    <nav aria-label="Sections" className="flex items-center gap-1 text-sm">
      {sections.map((s) => {
        const active = s.match(pathname);
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-2.5 py-1 transition-colors ${active ? "bg-ink/[0.07] font-medium text-ink" : "text-muted hover:bg-ink/[0.04] hover:text-ink"}`}
          >
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}
