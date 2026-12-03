// `url` comes from site.yml (`subscribe_url`). The form GETs it with the
// reader's `email`, which Substack-style subscribe pages pre-fill. Without a
// URL there is nowhere to send the reader, so nothing renders.
export function Subscribe({ url }: { url: string | null }) {
  if (!url) return null;
  return (
    <form
      action={url}
      method="get"
      target="_blank"
      rel="noopener"
      className="mx-auto flex max-w-md flex-col items-center gap-3 sm:flex-row"
    >
      <input
        type="email"
        name="email"
        required
        autoComplete="email"
        aria-label="Email address"
        placeholder="you@example.com"
        className="w-full rounded-md border border-muted/30 bg-paper px-4 py-2 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
      />
      <button
        type="submit"
        className="w-full shrink-0 rounded-md bg-ink px-5 py-2 text-sm font-semibold text-paper hover:bg-ink/90 sm:w-auto"
      >
        Subscribe
      </button>
    </form>
  );
}
