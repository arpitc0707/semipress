// The page a browser gets when the Studio refuses it (no or old access link):
// a small card in the Studio's look instead of bare text. Self-contained, as
// the middleware serves it without the app's CSS.
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function deniedPage(reason: string): string {
  const message = escapeHtml(reason).replace(/`([^`]+)`/g, "<code>$1</code>");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Semipress Studio</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #fdfcfa; color: #1a1a1a;
    font: 15px/1.6 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
  main { max-width: 26rem; margin: 1.5rem; padding: 1.75rem 2rem; background: #fff; border-radius: 0.75rem;
    box-shadow: 0 0 0 1px rgba(26,26,26,0.08), 0 12px 32px -12px rgba(26,26,26,0.18); }
  .brand { font-size: 13px; font-weight: 600; margin: 0 0 1rem; } .brand span { font-weight: 400; color: #6b6b6b; }
  h1 { font-size: 18px; font-weight: 600; letter-spacing: -0.01em; margin: 0 0 0.5rem; }
  p { margin: 0; color: #4a4a4a; }
  code { font: 13px ui-monospace, "SF Mono", Menlo, monospace; background: rgba(26,26,26,0.06); padding: 0.1em 0.35em; border-radius: 4px; }
  .hint { margin-top: 1rem; font-size: 13px; color: #6b6b6b; }
</style></head>
<body><main>
  <p class="brand">Semipress <span>Studio</span></p>
  <h1>Open the Studio from its link</h1>
  <p>${message}</p>
  <p class="hint">The link is in the terminal where the Studio is running and starts with <code>http://127.0.0.1</code>. To start the Studio, run <code>semi studio</code>.</p>
</main></body></html>`;
}
