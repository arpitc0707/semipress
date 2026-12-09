"use client";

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
  return (
    <nav aria-label="Sections" className="flex items-center gap-1 text-sm">
      {SECTIONS.map((s) => {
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
