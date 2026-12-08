"use client";

import "./globals.css";

// Shown when the root layout itself fails (it loads the site settings, so a
// database outage lands here). It replaces the whole document, so there is no
// navbar, footer or theme: only the built-in look and neutral copy.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <head>
        <title>Something went wrong</title>
      </head>
      <body className="flex min-h-screen flex-col">
        <main className="mx-auto max-w-[720px] flex-1 px-4 py-24 text-center">
          <h1 className="font-serif text-3xl font-bold">Something went wrong</h1>
          <p className="mt-4 text-muted">The site couldn&apos;t load. It&apos;s probably temporary.</p>
          <p className="mt-6 flex justify-center gap-6">
            <button type="button" onClick={reset} className="text-accent underline">
              Try again
            </button>
            <a href="/" className="text-accent underline">
              Go back home
            </a>
          </p>
        </main>
      </body>
    </html>
  );
}
