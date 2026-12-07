export function Hero({
  headline,
  bioHtml,
}: {
  headline: string;
  bioHtml: string;
}) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 text-center">
      <h1 className="font-serif text-3xl font-bold sm:text-4xl">{headline}</h1>
      {/* bio is optional in site.yml; an empty one renders nothing. */}
      {bioHtml.trim() && (
        <div
          className="prose prose-sm mx-auto mt-3 max-w-none text-muted prose-a:text-accent"
          dangerouslySetInnerHTML={{ __html: bioHtml }}
        />
      )}
    </div>
  );
}
