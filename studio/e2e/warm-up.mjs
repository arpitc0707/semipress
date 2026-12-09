// Playwright global setup. The Studio runs on Next's dev server, which
// compiles each page on its first visit; after a code change that can take
// longer than a test waits. Visit every page once first.
import { PORT, TOKEN } from "./paths.mjs";

const BASE = `http://127.0.0.1:${PORT}`;
const PAGES = ["/", "/posts/hello-world", "/pages", "/series", "/site"];

export default async function warmUp() {
  const headers = { cookie: `semipress_studio=${TOKEN}` };
  for (const page of PAGES) {
    const res = await fetch(BASE + page, { headers });
    if (!res.ok) throw new Error(`Warm-up: ${page} returned ${res.status}`);
    await res.text();
  }
}
