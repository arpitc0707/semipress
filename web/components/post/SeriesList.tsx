import type { SeriesSiblingPost } from "@/lib/series";

export function SeriesList({
  siblings,
  currentSlug,
}: {
  siblings: SeriesSiblingPost[];
  currentSlug: string;
}) {
  if (siblings.length === 0) return null;

  return (
    <div id="series-list" className="mt-6 text-sm">
      <p className="font-semibold uppercase tracking-wide text-xs text-muted">In this series</p>
      <ol className="mt-2 space-y-2">
        {siblings.map((sibling) => (
          <li key={sibling.slug}>
            {sibling.slug === currentSlug ? (
              <span className="font-semibold">
                {sibling.seriesOrder}. {sibling.title}
              </span>
            ) : (
              <a href={`/p/${sibling.slug}`} className="text-muted hover:text-ink">
                {sibling.seriesOrder}. {sibling.title}
              </a>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
