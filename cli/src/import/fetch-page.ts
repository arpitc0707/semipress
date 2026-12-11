// cli/src/import/fetch-page.ts
// The real network for `semi import`: a page, an image, and a browser for pages
// that only show their text once JavaScript has run.
import { NetworkError } from "../errors.js";
import { ImportError } from "./types.js";

const AGENT = "Mozilla/5.0 (compatible; SemipressImporter/0.1; +https://github.com/semipress/semipress)";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_PAGE_CHARS = 15_000_000;

export async function fetchPage(url: string, fetchImpl: typeof fetch = fetch): Promise<{ html: string; url: string }> {
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { "user-agent": AGENT, accept: "text/html,application/xhtml+xml" }, redirect: "follow", signal: AbortSignal.timeout(30_000) });
  } catch (err) {
    throw new NetworkError(`Couldn't reach ${url}: ${(err as Error).message}. Check the link and your internet connection.`);
  }
  if (res.status === 404 || res.status === 410) throw new ImportError(`There's no post at ${url} (the site said it wasn't found). Check the link.`, "bad-url");
  if ([401, 403, 429, 451].includes(res.status)) {
    throw new NetworkError(`That site wouldn't let Semipress read ${url} (it answered ${res.status}). Try a different post, or the same post's public link.`);
  }
  if (!res.ok) throw new NetworkError(`That site had a problem (it answered ${res.status}) when reading ${url}. Try again in a little while.`);
  const type = res.headers.get("content-type") ?? "";
  if (type && !/html|xml/i.test(type)) throw new ImportError(`${url} isn't a web page (it's ${type.split(";")[0]}).`, "not-html");
  const html = await res.text();
  if (html.length > MAX_PAGE_CHARS) throw new ImportError(`${url} is far larger than a normal post, so it was not read. Check that it's the link to a single post.`, "not-html");
  return { html, url: res.url || url };
}

export async function downloadImage(url: string, fetchImpl: typeof fetch = fetch): Promise<{ bytes: Buffer; contentType: string }> {
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { "user-agent": AGENT }, redirect: "follow", signal: AbortSignal.timeout(30_000) });
  } catch (err) {
    throw new NetworkError(`couldn't download ${url}: ${(err as Error).message}`);
  }
  if (!res.ok) throw new NetworkError(`couldn't download ${url} (it answered ${res.status})`);
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_IMAGE_BYTES) throw new NetworkError(`${url} is over 10 MB`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES) throw new NetworkError(`${url} is over 10 MB`);
  return { bytes, contentType: (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() };
}

/** Opens the page in a real (headless) browser and returns what it shows once loaded. */
export async function renderPage(url: string): Promise<{ html: string; url: string }> {
  const { chromium } = await import("playwright");
  let browser;
  try {
    browser = await chromium.launch();
  } catch {
    throw new NetworkError("This page needs a browser to read, and Semipress's browser isn't installed. Run `npx playwright install chromium` and try again.");
  }
  try {
    const page = await browser.newPage({ userAgent: AGENT });
    await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
    return { html: await page.content(), url: page.url() };
  } catch (err) {
    throw new NetworkError(`The browser couldn't open ${url}: ${(err as Error).message}`);
  } finally {
    await browser.close();
  }
}
