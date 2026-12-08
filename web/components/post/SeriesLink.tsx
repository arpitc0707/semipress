import Link from "next/link";

// "Series title | Part 1 of 2" above a post's title: the series title links to
// the series page; the part label is plain text.
export function SeriesLink({
  seriesSlug,
  seriesTitle,
  partLabel,
}: {
  seriesSlug: string;
  seriesTitle: string;
  partLabel: string;
}) {
  return (
    <p className="text-sm font-semibold">
      <Link href={`/series/${seriesSlug}`} className="text-accent hover:underline">
        {seriesTitle}
      </Link>
      <span className="mx-2 font-normal text-muted" aria-hidden="true">
        |
      </span>
      <span className="text-muted">{partLabel}</span>
    </p>
  );
}
