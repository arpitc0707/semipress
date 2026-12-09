import Link from "next/link";
import type { ReactNode } from "react";
import { SectionNav } from "./SectionNav";

export function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-6 border-b border-ink/10 bg-paper/90 px-5 backdrop-blur">
      <div className="flex items-center gap-6">
        <Link href="/" className="text-[15px] font-semibold tracking-tight">
          Semipress <span className="font-normal text-muted">Studio</span>
        </Link>
        <SectionNav />
      </div>
      <div className="flex items-center gap-4">{children}</div>
    </header>
  );
}
