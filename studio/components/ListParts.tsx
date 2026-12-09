import Link from "next/link";
import type { ReactNode } from "react";
import { Loading } from "./Loading";

// The pieces the Posts, Pages and Series lists share, so they look alike.

export function ListHeader({ title, count, noun, action }: { title: string; count: number | null; noun: [string, string]; action: ReactNode }) {
  return (
    <div className="mb-8 flex items-end justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {count !== null && count > 0 && <p className="mt-1 text-sm text-muted">{`${count} ${count === 1 ? noun[0] : noun[1]}`}</p>}
      </div>
      {action}
    </div>
  );
}

export const NEW_BUTTON = "rounded-md bg-accent px-3.5 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-accent/90";

export function ListGroupHeading({ id, label, count }: { id: string; label: string; count: number }) {
  return (
    <h2 id={id} className="mb-2 flex items-baseline gap-2 border-b border-ink/10 pb-2 text-xs font-semibold uppercase tracking-wider text-muted">
      {label}
      <span className="font-normal tabular-nums">{count}</span>
    </h2>
  );
}

// One item: its title in the publication's heading font, a line of details
// under it, something on the right (when it was edited, how many posts), and
// a detail that shows on hover (its address).
export function ListRow({
  href,
  title,
  details,
  hover,
  aside,
  error,
}: {
  href: string;
  title: string;
  details?: ReactNode;
  hover?: string;
  aside?: ReactNode;
  error?: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="group -mx-3 flex items-baseline justify-between gap-6 rounded-lg px-3 py-3.5 transition-colors hover:bg-ink/[0.035]"
      >
        <div className="min-w-0">
          <div className="font-serif text-[19px] font-semibold leading-snug text-ink">{title}</div>
          {(details || hover) && (
            // One line: the details and the hover address shorten (…) rather
            // than wrap, so every row is the same height.
            <div className="mt-1 flex min-w-0 items-baseline gap-x-3 whitespace-nowrap text-[13px] text-muted">
              {details && <span className="min-w-0 truncate">{details}</span>}
              {hover && <span className="hidden min-w-0 truncate font-mono text-xs group-hover:inline">{hover}</span>}
            </div>
          )}
          {error && <div className="mt-1 text-xs text-red-700">{error}</div>}
        </div>
        {aside && <div className="shrink-0 text-[13px] text-muted">{aside}</div>}
      </Link>
    </li>
  );
}

export function ListState({ error, loading, empty }: { error: string | null; loading: boolean; empty: string | null }) {
  if (error)
    return (
      <p role="alert" className="text-sm text-red-700">
        {error}
      </p>
    );
  if (loading) return <Loading />;
  return empty ? <p className="text-sm text-muted">{empty}</p> : null;
}
