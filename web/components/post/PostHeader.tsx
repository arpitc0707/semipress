import { SeriesLink } from "./SeriesLink";

type PostHeaderProps = {
  seriesTitle: string | null;
  partLabel: string | null;
  title: string;
  subtitle: string | null;
  publishedAt: string;
  readingTimeMinutes: number;
  author: string | null;
};

export function PostHeader({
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
    <header className="mb-8">
      {seriesTitle && partLabel && <SeriesLink seriesTitle={seriesTitle} partLabel={partLabel} />}
      <h1 className="font-serif text-5xl font-bold sm:text-6xl">{title}</h1>
      {subtitle && (
        <p className="mt-1 font-serif text-xl italic text-muted sm:text-2xl">{subtitle}</p>
      )}
      <p className="mt-3 text-sm text-muted">
        {author && `${author} · `}
        {formattedDate} · {readingTimeMinutes} min read
      </p>
    </header>
  );
}
