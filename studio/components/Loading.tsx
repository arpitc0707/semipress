// "Loading…" with a small spinner. It fades in after a moment, so a quick
// load doesn't flash it.
export function Loading({ label = "Loading…", className = "" }: { label?: string; className?: string }) {
  return (
    <p role="status" className={`studio-fade-in flex items-center gap-2 text-sm text-muted ${className}`}>
      <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-ink/15 border-t-ink/50" />
      {label}
    </p>
  );
}
