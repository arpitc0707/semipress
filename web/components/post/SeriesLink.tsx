"use client";

export function SeriesLink({
  seriesTitle,
  partLabel,
}: {
  seriesTitle: string;
  partLabel: string;
}) {
  const handleClick = () => {
    window.dispatchEvent(new CustomEvent("semipress:open-series-sheet"));
  };

  return (
    <a
      href="#series-list"
      onClick={handleClick}
      className="text-sm font-semibold text-accent hover:underline"
    >
      {seriesTitle}, {partLabel}
    </a>
  );
}
