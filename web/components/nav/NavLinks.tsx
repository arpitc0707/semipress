"use client";

import { usePathname } from "next/navigation";
import type { NavItem } from "@/lib/site";

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <>
      {items.map((item) => {
        const isActive = pathname === item.href;
        return (
          <a
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className="relative hover:text-accent"
          >
            {item.label}
            {/* -bottom-2.5 must match the nav row's py-2.5 in Navbar.tsx so the marker sits on the bottom rule */}
            {isActive && (
              <span aria-hidden="true" className="absolute inset-x-0 -bottom-2.5 h-px bg-ink" />
            )}
          </a>
        );
      })}
    </>
  );
}
