export default function NotFound() {
  return (
    <div className="mx-auto max-w-[720px] px-4 py-24 text-center">
      <h1 className="font-serif text-3xl font-bold">Page not found</h1>
      <p className="mt-4 text-muted">
        <a href="/" className="text-accent underline">
          Go back home
        </a>
      </p>
    </div>
  );
}
