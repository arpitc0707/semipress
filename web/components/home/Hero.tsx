// The top of the homepage: headline, publication description (site.yml
// hero.subheadline) and creator bio. The last two are optional and hidden
// when empty. The Studio's Site preview mirrors this markup.
export function Hero({
  headline,
  description,
  creatorBioHtml,
}: {
  headline: string;
  description: string | null;
  creatorBioHtml: string;
}) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 text-center">
      <h1 className="font-serif text-3xl font-bold sm:text-4xl">{headline}</h1>
      {description && <p className="mt-3 text-lg text-ink/80">{description}</p>}
      {creatorBioHtml.trim() && (
        <div
          className="prose prose-sm mx-auto mt-3 max-w-none text-muted prose-a:text-accent"
          dangerouslySetInnerHTML={{ __html: creatorBioHtml }}
        />
      )}
    </div>
  );
}
