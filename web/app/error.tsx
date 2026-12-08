"use client";

// Shown when a page fails to load (for example the database is unreachable).
// The navbar and footer still render around it. Neutral copy: nothing here
// names a publication.
export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-[720px] px-4 py-24 text-center">
      <h1 className="font-serif text-3xl font-bold">Something went wrong</h1>
      <p className="mt-4 text-muted">This page couldn&apos;t load. It&apos;s probably temporary.</p>
      <p className="mt-6 flex justify-center gap-6">
        <button type="button" onClick={reset} className="text-accent underline">
          Try again
        </button>
        <a href="/" className="text-accent underline">
          Go back home
        </a>
      </p>
    </div>
  );
}
