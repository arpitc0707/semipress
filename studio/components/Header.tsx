import Link from "next/link";
import type { ReactNode } from "react";

export function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex items-center justify-between border-b border-neutral-200 bg-paper/95 px-6 py-3 backdrop-blur">
      <Link href="/" className="font-serif text-lg font-semibold">
        Semipress Studio
      </Link>
      <div className="flex items-center gap-4">{children}</div>
    </header>
  );
}
