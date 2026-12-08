import { SeriesLink } from "./SeriesLink";

type PostHeaderProps = {
  seriesSlug: string | null;
  seriesTitle: string | null;
  partLabel: string | null;
  title: string;
  subtitle: string | null;
  publishedAt: string;
  readingTimeMinutes: number;
  author: string | null;
};

export function PostHeader({
  seriesSlug,
  seriesTitle,
  partLabel,
  title,
  subtitle,
  publishedAt,
  readingTimeMinutes,
  author,
}: PostHeaderProps) {
  const formattedDate = new Date(publishedAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

  return (
    <header className="mb-12">
      {seriesSlug && seriesTitle && partLabel && (
        <div className="mb-5">
          <SeriesLink seriesSlug={seriesSlug} seriesTitle={seriesTitle} partLabel={partLabel} />
        </div>
      )}
      <h1 className="font-serif text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{title}</h1>
      {subtitle && (
        <p className="mt-5 font-serif text-lg italic leading-relaxed text-muted sm:text-xl">{subtitle}</p>
      )}
      <p className="mt-6 text-sm text-muted">
        {author && `${author} · `}
        {formattedDate} · {readingTimeMinutes} min read
      </p>
    </header>
  );
}
