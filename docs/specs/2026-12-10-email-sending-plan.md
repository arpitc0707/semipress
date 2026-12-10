# Email sending Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The core sends one transactional email at a time through Resend, wrapped in the publication's own layout, and offers it to site extensions as `ctx.sendMail`.

**Architecture:** A new dependency-free workspace package, `packages/mail`, holds the layout, the plain-text conversion, the transports (Resend over `fetch`, and a log transport) and `createMailer`. `semi publish` syncs `site.yml`'s `email` block and the theme's resolved values to `site_setting`. The site builds a mailer per request from those settings and the environment, and puts `sendMail`/`mailConfigured` into the extension context.

**Tech Stack:** TypeScript (ESM, run with `tsx`), `node:test`, Next.js 15 (site), Postgres via `postgres` (CLI), Resend's HTTP API.

**Spec:** `docs/specs/2026-12-10-email-sending-design.md`.

## Global Constraints

- One recipient per `sendMail` call; `to` with a `,` or `;` is `invalid`.
- `packages/mail` has no runtime dependencies; it calls `https://api.resend.com/emails` with `fetch`, timeout 10 s.
- Error codes, exactly: `not-configured`, `invalid`, `rejected`, `failed` (class `MailError`, `name === "MailError"`).
- `MAIL_TRANSPORT`: `resend` or `log`. Default `resend` when `RESEND_API_KEY` is set; `log` when it isn't and `NODE_ENV !== "production"`; in production a missing key is `not-configured`, never a silent log.
- Layout: table-based HTML, inline styles, max width 600 px, white card over the theme background; header = logo image if `logo_url` else the site title as text, linked to the site address; footer = `reason` (if given) then the site address, in the muted colour. Values from settings are HTML-escaped; the body is passed through untouched (so `{{ .ConfirmationURL }}` survives).
- Secrets: `RESEND_API_KEY` only in the host environment / `web/.env.local`; never in `site.yml`, the database or Git.
- Tests never call Resend (stub `fetch` or use a fake transport). DB tests run on local embedded Postgres, never the live DB; never load `cli/.env` or `web/.env.local`.
- Provider-neutral wording in docs; Substack is the example newsletter provider, Resend the mail sender.
- Commits: `git commit -s`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Before starting

- Another session is finishing the extensions platform on `main` (uncommitted CLI changes at the time of writing). Start only when `git status` shows none of its uncommitted work, then branch: `git switch -c email-sending`.
- Run `ls supabase/migrations` and use the next free number for the migration in Task 3 (0017 at the time of writing). The plan calls it `0017`; rename if taken.

## File structure

| File | Responsibility |
| --- | --- |
| `packages/mail/package.json` | Workspace package `@semipress/mail`, exports `./src/index.ts` |
| `packages/mail/src/layout.ts` | `MailSite`, `renderMailLayout`, `fontStack` |
| `packages/mail/src/text.ts` | `htmlToText` |
| `packages/mail/src/mailer.ts` | `Message`, `Transport`, `MailError`, `createMailer` |
| `packages/mail/src/transports.ts` | `resendTransport`, `logTransport`, `transportFromEnv` |
| `packages/mail/src/index.ts` | Re-exports |
| `packages/mail/test/*.test.ts` | Unit tests |
| `supabase/migrations/0017_site_setting_email.sql` | `email_from`, `email_reply_to`, `theme_values` |
| `cli/src/sync/sync-site.ts` | Parse/validate `email`, store it and `theme_values` |
| `cli/src/theme.ts` | `themeValues(theme)` (defaults filled) |
| `cli/src/schema.ts` | `email.from`, `email.reply_to` fields |
| `packages/extension-api/src/index.ts` | `MailMessage`, `isMailError`, `WebContext.sendMail/mailConfigured` |
| `web/lib/site.ts` | `emailFrom`, `emailReplyTo`, `themeValues` on `SiteSettings` |
| `web/lib/mail.ts` | `mailerFor(site, env)` |
| `web/lib/extensions.ts` | Accept `mail` and put it in `ctx` |
| `web/app/api/ext/[id]/[...path]/route.ts`, `web/app/ext/[id]/[...path]/page.tsx` | Pass the mailer |
| `studio/lib/site-form.ts` | **Email** section |
| Docs | `documentation.md`, `CLAUDE.md`, `roadmap.md`, extensions spec §14d, this spec |

---

### Task 1: Layout and plain text

**Files:**
- Create: `packages/mail/package.json`, `packages/mail/src/layout.ts`, `packages/mail/src/text.ts`, `packages/mail/src/index.ts`
- Test: `packages/mail/test/layout.test.ts`, `packages/mail/test/text.test.ts`

**Interfaces:**
- Produces:
  - `type MailSite = { title: string; url: string | null; logoUrl: string | null; theme: { fonts: { heading: string; body: string }; colors: { text: string; background: string; accent: string; muted: string } } }`
  - `renderMailLayout(opts: { site: MailSite; body: string; reason?: string }): string`
  - `fontStack(name: string): string`
  - `htmlToText(html: string): string`
  - `DEFAULT_MAIL_THEME: MailSite["theme"]` (the same values as `cli/src/theme.ts`'s `DEFAULT_COLORS`/`DEFAULT_FONT_NAMES`)

- [ ] **Step 1: Create the package**

`packages/mail/package.json`:

```json
{
  "name": "@semipress/mail",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Sends one transactional email through Resend, in the publication's layout.",
  "exports": { ".": "./src/index.ts" },
  "scripts": { "test": "node --import tsx --test test/**/*.test.ts" },
  "devDependencies": { "tsx": "^4.19.1", "typescript": "^5.6.3" }
}
```

Run `npm install` at the repo root so the workspace links it.

- [ ] **Step 2: Write the failing tests**

`packages/mail/test/layout.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MAIL_THEME, fontStack, renderMailLayout, type MailSite } from "../src/index.ts";

const site: MailSite = { title: "Field & Notes", url: "https://example.com", logoUrl: null, theme: DEFAULT_MAIL_THEME };

test("a site without a logo shows its escaped title, linked to the site", () => {
  const html = renderMailLayout({ site, body: "<p>Hi</p>" });
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<a href="https:\/\/example\.com"[^>]*><span[^>]*>Field &amp; Notes<\/span><\/a>/);
  assert.doesNotMatch(html, /<img/);
});

test("a logo replaces the title text, with the title as alt text", () => {
  const html = renderMailLayout({ site: { ...site, logoUrl: "https://cdn.example.com/logo.png" }, body: "" });
  assert.match(html, /<img src="https:\/\/cdn\.example\.com\/logo\.png" alt="Field &amp; Notes"/);
});

test("the body passes through untouched, placeholders included", () => {
  const body = '<p>Sign in: <a href="{{ .ConfirmationURL }}">link</a></p>';
  assert.ok(renderMailLayout({ site, body }).includes(body));
});

test("the footer has the reason, escaped, then the site address", () => {
  const html = renderMailLayout({ site, body: "", reason: "You joined <the> waitlist." });
  const reasonAt = html.indexOf("You joined &lt;the&gt; waitlist.");
  const addressAt = html.lastIndexOf(">example.com</a>");
  assert.ok(reasonAt > 0 && addressAt > reasonAt);
});

test("theme colours are used: background, text, accent for links, muted footer", () => {
  const theme = { fonts: DEFAULT_MAIL_THEME.fonts, colors: { text: "#111111", background: "#eeeeee", accent: "#cc0000", muted: "#777777" } };
  const html = renderMailLayout({ site: { ...site, theme }, body: '<a href="x">y</a>' });
  for (const c of ["#111111", "#eeeeee", "#cc0000", "#777777"]) assert.ok(html.includes(c), c);
  assert.match(html, /max-width:600px/);
});

test("no site address: no links to it, the title is plain text", () => {
  const html = renderMailLayout({ site: { ...site, url: null }, body: "" });
  assert.doesNotMatch(html, /href="null"/);
  assert.match(html, /Field &amp; Notes/);
});

test("font stacks fall back by family", () => {
  assert.equal(fontStack("Source Serif 4"), "'Source Serif 4', Georgia, 'Times New Roman', serif");
  assert.equal(fontStack("Inter"), "'Inter', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif");
  assert.equal(fontStack("PT Sans Serif"), "'PT Sans Serif', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif");
});
```

`packages/mail/test/text.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { htmlToText } from "../src/index.ts";

test("paragraphs become blank-line separated, breaks become newlines", () => {
  assert.equal(htmlToText("<p>One<br>two</p><p>Three</p>"), "One\ntwo\n\nThree");
});

test("links keep their targets", () => {
  assert.equal(htmlToText('<p>See <a href="https://x.com/a">the post</a>.</p>'), "See the post (https://x.com/a).");
});

test("a link whose text is its address isn't repeated", () => {
  assert.equal(htmlToText('<a href="https://x.com">https://x.com</a>'), "https://x.com");
});

test("list items become dashes; other tags are dropped; entities decoded", () => {
  assert.equal(htmlToText("<ul><li>A &amp; B</li><li><strong>C</strong></li></ul>"), "- A & B\n- C");
});

test("style and script contents are dropped", () => {
  assert.equal(htmlToText("<style>p{}</style><p>Hi</p><script>x()</script>"), "Hi");
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `cd packages/mail && npm test`
Expected: FAIL (cannot find `../src/index.ts`).

- [ ] **Step 4: Implement**

`packages/mail/src/layout.ts`:

```ts
// The one layout every email from the publication uses (spec §4). The body is
// trusted HTML from extension code and passes through untouched, so sign-in
// can later render Supabase's templates with {{ .ConfirmationURL }} in it.
export type MailTheme = {
  fonts: { heading: string; body: string };
  colors: { text: string; background: string; accent: string; muted: string };
};
export type MailSite = { title: string; url: string | null; logoUrl: string | null; theme: MailTheme };

// The site's built-in look (cli/src/theme.ts DEFAULT_COLORS / DEFAULT_FONT_NAMES).
export const DEFAULT_MAIL_THEME: MailTheme = {
  fonts: { heading: "Source Serif 4", body: "Inter" },
  colors: { text: "#1a1a1a", background: "#fdfcfa", accent: "#00576c", muted: "#6b6b6b" },
};

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Custom font files aren't embedded (most mail apps ignore them), so the
// theme's font name comes first and a safe stack follows.
export function fontStack(name: string): string {
  const serif = /serif/i.test(name) && !/sans/i.test(name);
  return `'${name}', ${serif ? "Georgia, 'Times New Roman', serif" : "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"}`;
}

const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

export function renderMailLayout(opts: { site: MailSite; body: string; reason?: string }): string {
  const { site, body, reason } = opts;
  const { colors, fonts } = site.theme;
  const title = escapeHtml(site.title);
  const url = site.url ? escapeHtml(site.url) : null;
  const heading = fontStack(fonts.heading).replace(/'/g, "&#39;");
  const text = fontStack(fonts.body).replace(/'/g, "&#39;");
  const brand = site.logoUrl
    ? `<img src="${escapeHtml(site.logoUrl)}" alt="${title}" height="32" style="display:block;height:32px;width:auto;border:0">`
    : `<span style="font-family:${heading};font-size:20px;font-weight:600;color:${colors.text}">${title}</span>`;
  const header = url ? `<a href="${url}" style="text-decoration:none;color:${colors.text}">${brand}</a>` : brand;
  const footer = [
    reason ? `<p style="margin:0 0 8px">${escapeHtml(reason)}</p>` : "",
    url ? `<p style="margin:0"><a href="${url}" style="color:${colors.muted}">${escapeHtml(host(site.url!))}</a></p>` : "",
  ].join("");
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>.body a{color:${colors.accent}}</style></head>
<body style="margin:0;padding:0;background:${colors.background}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${colors.background}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="padding:0 0 16px">${header}</td></tr>
<tr><td class="body" style="background:#ffffff;padding:32px;border-radius:8px;font-family:${text};font-size:16px;line-height:1.6;color:${colors.text}">${body}</td></tr>
<tr><td style="padding:16px 0 0;font-family:${text};font-size:13px;line-height:1.5;color:${colors.muted}">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}
```

Note: links inside the body pick up the accent from the `<style>` rule, which Gmail, Apple Mail and Outlook all honour in `<head>`; the layout's own links set colours inline.

`packages/mail/src/text.ts`:

```ts
// A plain-text version of an email body, for mail apps that show text only.
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ENTITIES[e]);

export function htmlToText(html: string): string {
  return decode(
    html
      .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, "")
      .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
        const label = inner.replace(/<[^>]+>/g, "").trim();
        return label === href || !label ? href : `${label} (${href})`;
      })
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<\/(p|div|h[1-6]|ul|ol|blockquote|table|tr)>/gi, "\n\n")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n\n(?=- )/g, "\n")
    .trim();
}
```

`packages/mail/src/index.ts`:

```ts
export * from "./layout.ts";
export * from "./text.ts";
```

- [ ] **Step 5: Run the tests**

Run: `cd packages/mail && npm test`
Expected: PASS (12 tests). If the list test fails on blank lines between items, adjust only the whitespace normalisation in `htmlToText`.

- [ ] **Step 6: Commit**

```bash
git add packages/mail package-lock.json
git commit -s -m "feat(mail): email layout and plain-text conversion

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Mailer, errors and transports

**Files:**
- Create: `packages/mail/src/mailer.ts`, `packages/mail/src/transports.ts`
- Modify: `packages/mail/src/index.ts`
- Test: `packages/mail/test/mailer.test.ts`, `packages/mail/test/transports.test.ts`

**Interfaces:**
- Consumes: `renderMailLayout`, `htmlToText`, `MailSite` (Task 1).
- Produces:
  - `type Message = { to: string; subject: string; html: string; text?: string; replyTo?: string; reason?: string }`
  - `type OutgoingEmail = { from: string; to: string; replyTo?: string; subject: string; html: string; text: string }`
  - `type Transport = (email: OutgoingEmail) => Promise<{ id: string }>`
  - `type MailErrorCode = "not-configured" | "invalid" | "rejected" | "failed"`
  - `class MailError extends Error { name: "MailError"; code: MailErrorCode; status?: number }`
  - `createMailer(opts: { from: string | null; replyTo: string | null; site: MailSite; transport: Transport | null; missing?: string[] }): { configured: boolean; sendMail(message: Message): Promise<{ id: string }> }`
  - `resendTransport(apiKey: string, fetchImpl?: typeof fetch): Transport`
  - `logTransport(write?: (line: string) => void, dir?: string): Transport`
  - `transportFromEnv(env: Record<string, string | undefined>): { transport: Transport | null; missing: string[] }`

- [ ] **Step 1: Write the failing tests**

`packages/mail/test/mailer.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MAIL_THEME, MailError, createMailer, type OutgoingEmail } from "../src/index.ts";

const site = { title: "T", url: "https://example.com", logoUrl: null, theme: DEFAULT_MAIL_THEME };
function fake() {
  const sent: OutgoingEmail[] = [];
  return { sent, transport: async (e: OutgoingEmail) => (sent.push(e), { id: "m_1" }) };
}

test("sends one wrapped email with a derived text version and the site's reply-to", async () => {
  const { sent, transport } = fake();
  const mailer = createMailer({ from: "T <hi@example.com>", replyTo: "me@example.com", site, transport });
  assert.equal(mailer.configured, true);
  const res = await mailer.sendMail({ to: "a@b.com", subject: "Welcome", html: "<p>Hello</p>", reason: "You joined." });
  assert.deepEqual(res, { id: "m_1" });
  assert.equal(sent[0].from, "T <hi@example.com>");
  assert.equal(sent[0].replyTo, "me@example.com");
  assert.match(sent[0].html, /<!DOCTYPE html>[\s\S]*<p>Hello<\/p>/);
  assert.equal(sent[0].text, "Hello\n\nYou joined.\n\nhttps://example.com");
});

test("a message's own text and reply-to win", async () => {
  const { sent, transport } = fake();
  const mailer = createMailer({ from: "hi@example.com", replyTo: "me@example.com", site, transport });
  await mailer.sendMail({ to: "a@b.com", subject: "S", html: "<p>x</p>", text: "custom", replyTo: "other@example.com" });
  assert.equal(sent[0].text, "custom\n\nhttps://example.com");
  assert.equal(sent[0].replyTo, "other@example.com");
});

test("not configured names what's missing", async () => {
  const mailer = createMailer({ from: null, replyTo: null, site, transport: null, missing: ["RESEND_API_KEY"] });
  assert.equal(mailer.configured, false);
  await assert.rejects(mailer.sendMail({ to: "a@b.com", subject: "S", html: "x" }), (err: MailError) => {
    assert.equal(err.name, "MailError");
    assert.equal(err.code, "not-configured");
    assert.match(err.message, /email\.from in site\.yml/);
    assert.match(err.message, /RESEND_API_KEY/);
    return true;
  });
});

test("invalid messages are refused before sending", async () => {
  const { sent, transport } = fake();
  const mailer = createMailer({ from: "hi@example.com", replyTo: null, site, transport });
  for (const m of [
    { to: "a@b.com, c@d.com", subject: "S", html: "x" },
    { to: "a@b.com;c@d.com", subject: "S", html: "x" },
    { to: "not-an-address", subject: "S", html: "x" },
    { to: "a@b.com", subject: " ", html: "x" },
    { to: "a@b.com", subject: "S", html: "" },
  ]) {
    await assert.rejects(mailer.sendMail(m), (err: MailError) => err.code === "invalid");
  }
  assert.equal(sent.length, 0);
});
```

`packages/mail/test/transports.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MailError, logTransport, resendTransport, transportFromEnv } from "../src/index.ts";

const email = { from: "T <hi@example.com>", to: "a@b.com", replyTo: "me@example.com", subject: "S", html: "<p>x</p>", text: "x" };

test("resendTransport posts the email to Resend with the key", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return Response.json({ id: "re_123" });
  }) as typeof fetch;
  const res = await resendTransport("re_key", fetchImpl)(email);
  assert.deepEqual(res, { id: "re_123" });
  assert.equal(seen!.url, "https://api.resend.com/emails");
  assert.equal(seen!.init.method, "POST");
  const headers = new Headers(seen!.init.headers);
  assert.equal(headers.get("authorization"), "Bearer re_key");
  assert.equal(headers.get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(String(seen!.init.body)), {
    from: "T <hi@example.com>", to: ["a@b.com"], reply_to: "me@example.com", subject: "S", html: "<p>x</p>", text: "x",
  });
  assert.ok(seen!.init.signal, "has a timeout signal");
});

test("a refusal from Resend is 'rejected' with its status and message", async () => {
  const fetchImpl = (async () => Response.json({ statusCode: 403, message: "The example.com domain is not verified." }, { status: 403 })) as unknown as typeof fetch;
  await assert.rejects(resendTransport("k", fetchImpl)(email), (err: MailError) => {
    assert.equal(err.code, "rejected");
    assert.equal(err.status, 403);
    assert.match(err.message, /not verified/);
    return true;
  });
});

test("a network failure is 'failed'", async () => {
  const fetchImpl = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
  await assert.rejects(resendTransport("k", fetchImpl)(email), (err: MailError) => err.code === "failed");
});

test("logTransport prints the headers and text and saves the HTML", async () => {
  const lines: string[] = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mail-test-"));
  const res = await logTransport((l) => lines.push(l), dir)(email);
  assert.match(res.id, /^log_/);
  const out = lines.join("\n");
  assert.match(out, /To: a@b\.com/);
  assert.match(out, /Subject: S/);
  const saved = out.match(/HTML saved to (\S+)/)![1];
  assert.equal(fs.readFileSync(saved, "utf8"), "<p>x</p>");
});

test("transportFromEnv picks resend, log, or nothing", () => {
  assert.ok(transportFromEnv({ RESEND_API_KEY: "k", NODE_ENV: "production" }).transport);
  assert.deepEqual(transportFromEnv({ NODE_ENV: "production" }).missing, ["RESEND_API_KEY"]);
  assert.equal(transportFromEnv({ NODE_ENV: "production" }).transport, null);
  const dev = transportFromEnv({ NODE_ENV: "development" });
  assert.ok(dev.transport);
  assert.deepEqual(dev.missing, []);
  assert.ok(transportFromEnv({ MAIL_TRANSPORT: "log", RESEND_API_KEY: "k", NODE_ENV: "production" }).transport);
  assert.deepEqual(transportFromEnv({ MAIL_TRANSPORT: "resend", NODE_ENV: "development" }).missing, ["RESEND_API_KEY"]);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd packages/mail && npm test`
Expected: FAIL (`createMailer` / `resendTransport` not exported).

- [ ] **Step 3: Implement**

`packages/mail/src/mailer.ts`:

```ts
import { renderMailLayout, type MailSite } from "./layout.ts";
import { htmlToText } from "./text.ts";

export type Message = { to: string; subject: string; html: string; text?: string; replyTo?: string; reason?: string };
export type OutgoingEmail = { from: string; to: string; replyTo?: string; subject: string; html: string; text: string };
export type Transport = (email: OutgoingEmail) => Promise<{ id: string }>;
export type MailErrorCode = "not-configured" | "invalid" | "rejected" | "failed";

export class MailError extends Error {
  override name = "MailError" as const;
  constructor(public code: MailErrorCode, message: string, public status?: number) {
    super(message);
  }
}

const ADDRESS_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

export function createMailer(opts: {
  from: string | null;
  replyTo: string | null;
  site: MailSite;
  transport: Transport | null;
  missing?: string[];
}) {
  const missing = [...(opts.from ? [] : ["email.from in site.yml"]), ...(opts.missing ?? [])];
  const configured = !!opts.from && !!opts.transport && missing.length === 0;
  return {
    configured,
    async sendMail(message: Message): Promise<{ id: string }> {
      if (!configured) throw new MailError("not-configured", `Email isn't set up: missing ${missing.join(" and ")}.`);
      const to = message.to?.trim() ?? "";
      if (!ADDRESS_RE.test(to)) throw new MailError("invalid", `"to" must be one email address, got "${message.to}".`);
      if (!message.subject?.trim()) throw new MailError("invalid", "The subject is empty.");
      if (!message.html?.trim()) throw new MailError("invalid", "The body is empty.");
      const footer = [message.reason, opts.site.url].filter(Boolean).join("\n\n");
      const text = [message.text ?? htmlToText(message.html), footer].filter(Boolean).join("\n\n");
      const replyTo = message.replyTo ?? opts.replyTo ?? undefined;
      return opts.transport!({
        from: opts.from!,
        to,
        ...(replyTo ? { replyTo } : {}),
        subject: message.subject.trim(),
        html: renderMailLayout({ site: opts.site, body: message.html, reason: message.reason }),
        text,
      });
    },
  };
}
```

`packages/mail/src/transports.ts`:

```ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MailError, type Transport } from "./mailer.ts";

const RESEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

export function resendTransport(apiKey: string, fetchImpl: typeof fetch = fetch): Transport {
  return async (email) => {
    let res: Response;
    try {
      res = await fetchImpl(RESEND_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: email.from,
          to: [email.to],
          ...(email.replyTo ? { reply_to: email.replyTo } : {}),
          subject: email.subject,
          html: email.html,
          text: email.text,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new MailError("failed", `Couldn't reach Resend: ${(err as Error).message}`);
    }
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok || !body.id) {
      throw new MailError("rejected", `Resend refused the email (${res.status}): ${body.message ?? "no reason given"}`, res.status);
    }
    return { id: body.id };
  };
}

// Local development: print the email and save its HTML so it can be opened
// in a browser. Never used in production (transportFromEnv).
export function logTransport(write: (line: string) => void = console.log, dir = os.tmpdir()): Transport {
  return async (email) => {
    const id = `log_${Date.now().toString(36)}`;
    const file = path.join(dir, `semipress-mail-${id}.html`);
    fs.writeFileSync(file, email.html);
    write(
      [`--- email (not sent: MAIL_TRANSPORT=log) ---`, `From: ${email.from}`, `To: ${email.to}`,
        ...(email.replyTo ? [`Reply-To: ${email.replyTo}`] : []), `Subject: ${email.subject}`, "", email.text, "",
        `HTML saved to ${file}`, `---`].join("\n"),
    );
    return { id };
  };
}

export function transportFromEnv(env: Record<string, string | undefined>): { transport: Transport | null; missing: string[] } {
  const key = env.RESEND_API_KEY;
  const mode = env.MAIL_TRANSPORT ?? (key ? "resend" : env.NODE_ENV === "production" ? "resend" : "log");
  if (mode === "log") return { transport: logTransport(), missing: [] };
  if (!key) return { transport: null, missing: ["RESEND_API_KEY"] };
  return { transport: resendTransport(key), missing: [] };
}
```

Append to `packages/mail/src/index.ts`:

```ts
export * from "./mailer.ts";
export * from "./transports.ts";
```

- [ ] **Step 4: Run the tests**

Run: `cd packages/mail && npm test`
Expected: PASS (all tests in both files plus Task 1's).

- [ ] **Step 5: Type-check**

Run: `cd packages/mail && npx tsc --noEmit --strict --module nodenext --moduleResolution nodenext --allowImportingTsExtensions --target es2022 src/*.ts`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add packages/mail
git commit -s -m "feat(mail): createMailer, Resend and log transports, MailError

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: `email` in site.yml, synced with the theme's values

**Files:**
- Create: `supabase/migrations/0017_site_setting_email.sql`
- Modify: `cli/src/sync/sync-site.ts` (type `SiteYml`, `parseSiteYml`, the upsert), `cli/src/theme.ts` (add `themeValues`), `cli/src/schema.ts` (site fields)
- Test: `cli/test/sync-site.test.ts`, `cli/test/theme.test.ts` (or the existing theme test file)

**Interfaces:**
- Produces: `site_setting.email_from text`, `site_setting.email_reply_to text`, `site_setting.theme_values jsonb` shaped exactly like `MailTheme` (`{ fonts: { heading, body }, colors: { text, background, accent, muted } }`, defaults filled in). Exported `themeValues(theme: Theme | undefined): { fonts: Record<FontRole, string>; colors: Record<ColorKey, string> }` and `isEmailAddress(value: string): boolean` / `isFromAddress(value: string): boolean` from `sync-site.ts`.

Why `theme_values`: `site_setting` stores the theme only as finished CSS (`theme_css`), and the email layout needs the colours and font names themselves.

- [ ] **Step 1: Write the migration**

`supabase/migrations/0017_site_setting_email.sql`:

```sql
-- 0017_site_setting_email.sql
-- site.yml email.from / email.reply_to: the sender of emails the site sends
-- (ctx.sendMail). theme_values: the theme's font names and colours with
-- defaults filled in, for the email layout (theme_css is CSS only). Apply
-- before deploying a site that reads them.
alter table site_setting add column email_from text;
alter table site_setting add column email_reply_to text;
alter table site_setting add column theme_values jsonb;
```

- [ ] **Step 2: Write the failing tests**

In `cli/test/sync-site.test.ts`, follow the existing `previous_site_url` round-trip test (local Postgres; see `documentation.md` and the DB-test setup already used by that file). Add:

```ts
test("email.from and reply_to round-trip, with the theme's values", async () => {
  // Write a site.yml containing, besides the required fields:
  //   email:
  //     from: "Field Notes <hi@example.com>"
  //     reply_to: "me@example.com"
  //   theme:
  //     colors: { accent: "#cc0000" }
  // using the same temp-folder helper as the previous_site_url test, then:
  await syncSite(siteFile);
  const [row] = await sql`select email_from, email_reply_to, theme_values from site_setting where id = 1`;
  assert.equal(row.email_from, "Field Notes <hi@example.com>");
  assert.equal(row.email_reply_to, "me@example.com");
  assert.deepEqual(row.theme_values, {
    fonts: { heading: "Source Serif 4", body: "Inter" },
    colors: { text: "#1a1a1a", background: "#fdfcfa", accent: "#cc0000", muted: "#6b6b6b" },
  });
});
```

Restore the snapshot columns at the end the same way the existing test does (add `email_from`, `email_reply_to`, `theme_values` to its snapshot/restore).

Parsing tests (no database):

```ts
test("email.from accepts an address or Name <address>", () => {
  for (const ok of ["hi@example.com", "Field Notes <hi@example.com>", "\"Notes, Inc\" <hi@example.com>"]) {
    assert.equal(parseSiteYml(yml({ email: { from: ok } }), "site.yml").email?.from, ok);
  }
});

test("a malformed email.from or reply_to is a validation error naming the field", () => {
  assert.throws(() => parseSiteYml(yml({ email: { from: "hi at example" } }), "site.yml"), /"email\.from"/);
  assert.throws(() => parseSiteYml(yml({ email: { from: "A <a@b.com> <c@d.com>" } }), "site.yml"), /"email\.from"/);
  assert.throws(() => parseSiteYml(yml({ email: { from: "a@b.com", reply_to: "Me <me@b.com>" } }), "site.yml"), /"email\.reply_to"/);
  assert.throws(() => parseSiteYml(yml({ email: { reply_to: "me@b.com" } }), "site.yml"), /"email\.from"/);
});
```

`yml(extra)` is a small helper in the test file returning a valid site.yml string (`site_title`, `hero.headline`) merged with `extra`, serialised with the same YAML library the CLI uses (`yaml`'s `stringify`); add it if the file has none.

In the theme tests:

```ts
test("themeValues fills defaults", () => {
  assert.deepEqual(themeValues(undefined), {
    fonts: { heading: "Source Serif 4", body: "Inter" },
    colors: { text: "#1a1a1a", background: "#fdfcfa", accent: "#00576c", muted: "#6b6b6b" },
  });
  assert.equal(themeValues({ fonts: { body: { name: "Lora", files: [] } } }).fonts.body, "Lora");
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `cd cli && SUPABASE_DB_URL=<local embedded Postgres URL> node --import tsx --test test/sync-site.test.ts test/theme.test.ts`
Expected: FAIL (`themeValues` not exported; `email` not parsed; columns missing until the migration is applied to the local database — apply `0017` there the same way the test setup applies the others).

- [ ] **Step 4: Implement**

`cli/src/theme.ts`, add:

```ts
// The theme as plain values with defaults filled in, for places that can't use
// the CSS (the email layout). Same shape as @semipress/mail's MailTheme.
export function themeValues(theme: Theme | undefined): { fonts: Record<FontRole, string>; colors: Record<ColorKey, string> } {
  return {
    fonts: { heading: theme?.fonts?.heading?.name ?? DEFAULT_FONT_NAMES.heading, body: theme?.fonts?.body?.name ?? DEFAULT_FONT_NAMES.body },
    colors: { ...DEFAULT_COLORS, ...(theme?.colors ?? {}) },
  };
}
```

`cli/src/sync/sync-site.ts`:

```ts
// add to type SiteYml
  email?: { from?: string; reply_to?: string };

// helpers, next to isSiteUrl
const ADDRESS_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
export const isEmailAddress = (value: string) => ADDRESS_RE.test(value.trim());
// "address" or "Display Name <address>", with exactly one <...>.
export function isFromAddress(value: string): boolean {
  const m = value.trim().match(/^(.*?)\s*<([^<>]+)>$/);
  if (!m) return isEmailAddress(value);
  return !m[1].includes("<") && !m[1].includes(">") && isEmailAddress(m[2]);
}
```

In `parseSiteYml`, after the `previous_site_url` check:

```ts
  if (data.email !== undefined) {
    if (!isMapping(data.email)) throw invalid('"email" (mapping with "from" and optional "reply_to")');
    const { from, reply_to } = data.email as { from?: unknown; reply_to?: unknown };
    if (typeof from !== "string" || !isFromAddress(from)) {
      throw invalid('"email.from" (the sender, such as "Your Publication <hello@example.com>")');
    }
    if (reply_to !== undefined && (typeof reply_to !== "string" || !isEmailAddress(reply_to))) {
      throw invalid('"email.reply_to" (one email address, such as "you@example.com")');
    }
  }
```

(Use the file's existing mapping check if it has one under another name; otherwise define `const isMapping = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);`.)

In `syncSite`'s upsert, add the three columns to the column list, the values (`${data.email?.from?.trim() ?? null}, ${data.email?.reply_to?.trim() ?? null}, ${sql.json(themeValues(data.theme))}`) and the `on conflict` set list (`email_from = excluded.email_from, email_reply_to = excluded.email_reply_to, theme_values = excluded.theme_values`). Import `themeValues` from `../theme.js`.

Note: the content hash covers raw `site.yml`, so changing `email` re-syncs. A site already synced before this change keeps `theme_values` null until its next real change; the site falls back to the default theme in that case (Task 4).

`cli/src/schema.ts`, after the `subscribe_url` field:

```ts
        { name: "email.from", required: false, type: "string", notes: 'sender of emails the site sends (ctx.sendMail): "Name <address>" or an address; its domain must be verified in Resend; email is off when absent', label: "Send emails from", description: "Emails the site sends (for example a waitlist confirmation) come from this address, such as \"Your Publication <hello@example.com>\". Verify its domain in Resend first. Newsletters still go out from Substack." },
        { name: "email.reply_to", required: false, type: "string", notes: "where replies go; email.from when absent", label: "Replies go to", description: "Where replies to those emails go. The sending address when empty." },
```

- [ ] **Step 5: Run the CLI tests**

Run: `cd cli && SUPABASE_DB_URL=<local embedded Postgres URL> npm test`
Expected: PASS, including the existing schema tests (update any schema snapshot test that lists site fields, adding the two names).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0017_site_setting_email.sql cli/src cli/test
git commit -s -m "feat(cli): email.from/reply_to in site.yml; store the theme's values

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `ctx.sendMail` on the site

**Files:**
- Modify: `packages/extension-api/src/index.ts`, `web/package.json`, `web/next.config.ts`, `web/lib/site.ts`, `web/lib/extensions.ts`, `web/app/api/ext/[id]/[...path]/route.ts`, `web/app/ext/[id]/[...path]/page.tsx`
- Create: `web/lib/mail.ts`
- Test: `web/test/extensions.test.ts`, `web/test/mail.test.ts`, `packages/extension-api/test/index.test.ts`

**Interfaces:**
- Consumes: `createMailer`, `transportFromEnv`, `DEFAULT_MAIL_THEME`, `MailSite`, `Transport` (Tasks 1–2); `email_from`, `email_reply_to`, `theme_values`, `logo_url` columns (Task 3).
- Produces:
  - In `@semipress/extension-api`: `type MailMessage = { to: string; subject: string; html: string; text?: string; replyTo?: string; reason?: string }`, `type MailErrorCode`, `isMailError(err: unknown): err is Error & { code: MailErrorCode; status?: number }`, and on `WebContext`: `sendMail: (message: MailMessage) => Promise<{ id: string }>; mailConfigured: boolean`.
  - `web/lib/mail.ts`: `type Mail = { configured: boolean; sendMail(m: MailMessage): Promise<{ id: string }> }`, `mailerFor(site: SiteSettings | null, env?: Record<string, string | undefined>, transport?: Transport): Mail`.
  - `resolveTarget`/`dispatchApi` accept optional `mail?: Mail` (default: not configured).

- [ ] **Step 1: Write the failing tests**

`packages/extension-api/test/index.test.ts`, add:

```ts
test("isMailError recognises a MailError by name and code", () => {
  const err = Object.assign(new Error("x"), { name: "MailError", code: "rejected" });
  assert.ok(isMailError(err));
  assert.ok(!isMailError(new Error("x")));
  assert.ok(!isMailError("MailError"));
});
```

`web/test/mail.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { OutgoingEmail } from "@semipress/mail";
import { mailerFor } from "../lib/mail.ts";

const settings = {
  siteTitle: "Field Notes", siteUrl: "https://example.com", logoUrl: null,
  emailFrom: "Field Notes <hi@example.com>", emailReplyTo: null,
  themeValues: { fonts: { heading: "Lora", body: "Inter" }, colors: { text: "#111111", background: "#eeeeee", accent: "#cc0000", muted: "#777777" } },
} as any;

test("not configured without the key in production", () => {
  assert.equal(mailerFor(settings, { NODE_ENV: "production" }).configured, false);
});

test("not configured without email.from", () => {
  assert.equal(mailerFor({ ...settings, emailFrom: null }, { RESEND_API_KEY: "k" }).configured, false);
});

test("sends with the site's sender and theme", async () => {
  const sent: OutgoingEmail[] = [];
  const mail = mailerFor(settings, { RESEND_API_KEY: "k" }, async (e) => (sent.push(e), { id: "1" }));
  assert.equal(mail.configured, true);
  await mail.sendMail({ to: "a@b.com", subject: "S", html: "<p>x</p>" });
  assert.equal(sent[0].from, "Field Notes <hi@example.com>");
  assert.ok(sent[0].html.includes("#cc0000"));
});

test("a site synced before theme_values existed uses the default theme", async () => {
  const sent: OutgoingEmail[] = [];
  const mail = mailerFor({ ...settings, themeValues: null }, { RESEND_API_KEY: "k" }, async (e) => (sent.push(e), { id: "1" }));
  await mail.sendMail({ to: "a@b.com", subject: "S", html: "<p>x</p>" });
  assert.ok(sent[0].html.includes("#00576c"));
});
```

`web/test/extensions.test.ts`, add a route to the test extension's `api` and a test:

```ts
// in ext.web.api:
      welcome: {
        POST: async (_req, ctx) => {
          if (!ctx.mailConfigured) return Response.json({ sent: false });
          const { id } = await ctx.sendMail({ to: "a@b.com", subject: "Hi", html: "<p>Hi</p>" });
          return Response.json({ sent: true, id });
        },
      },

// new test
test("routes get sendMail and mailConfigured", async () => {
  const sent: string[] = [];
  const mail = { configured: true, sendMail: async (m: { to: string }) => (sent.push(m.to), { id: "m1" }) };
  const req = (m?: typeof mail) => dispatchApi({
    registry: [ext], id: "hello", path: ["welcome"], method: "POST",
    request: new Request("http://x/api/ext/hello/welcome", { method: "POST" }),
    lookup: on, site, supabase: {}, env: { HELLO_API_KEY: "k" }, mail: m,
  });
  assert.deepEqual(await (await req(mail)).json(), { sent: true, id: "m1" });
  assert.deepEqual(sent, ["a@b.com"]);
  assert.deepEqual(await (await req()).json(), { sent: false });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd packages/extension-api && npm test; cd ../../web && npm test`
Expected: FAIL (`isMailError`, `../lib/mail.ts`, `mail` option missing).

- [ ] **Step 3: Implement**

`packages/extension-api/src/index.ts`, near `WebContext`:

```ts
// ---------- Email (core; see docs/specs/2026-12-10-email-sending-design.md) ----------

export type MailMessage = {
  /** Exactly one address. */
  to: string;
  subject: string;
  /** The body only; the core wraps it in the publication's layout. Escape reader-supplied text with escapeHtml. */
  html: string;
  /** Plain-text body; derived from html when absent. */
  text?: string;
  replyTo?: string;
  /** Footer line saying why the reader got this, e.g. "You joined the waitlist on example.com." */
  reason?: string;
};
export type MailErrorCode = "not-configured" | "invalid" | "rejected" | "failed";
export function isMailError(err: unknown): err is Error & { code: MailErrorCode; status?: number } {
  return err instanceof Error && err.name === "MailError" && typeof (err as { code?: unknown }).code === "string";
}
```

and add to `WebContext`:

```ts
  /** Sends one email in the publication's layout. Throws a MailError (see isMailError). */
  sendMail: (message: MailMessage) => Promise<{ id: string }>;
  /** False when email.from or RESEND_API_KEY is missing; sendMail then throws "not-configured". */
  mailConfigured: boolean;
```

`web/package.json`: add `"@semipress/mail": "*"` to `dependencies`; run `npm install` at the root. `web/next.config.ts`: `transpilePackages: ["@semipress/extension-api", "@semipress/mail", ...extensionPackages()]`.

`web/lib/site.ts`: add `email_from, email_reply_to, theme_values` to the `select`, to the `row` type (`email_from: string | null; email_reply_to: string | null; theme_values: MailTheme | null;`) and to `SiteSettings` / the returned object:

```ts
  emailFrom: string | null; // site.yml email.from
  emailReplyTo: string | null; // site.yml email.reply_to
  themeValues: MailTheme | null; // theme font names and colours; null before the first sync that stores them
```

```ts
    emailFrom: row.email_from || null,
    emailReplyTo: row.email_reply_to || null,
    themeValues: row.theme_values,
```

(`import type { MailTheme } from "@semipress/mail";`)

`web/lib/mail.ts`:

```ts
// web/lib/mail.ts
// Builds the mailer an extension route or page gets as ctx.sendMail, from
// site.yml's email settings and the host's RESEND_API_KEY. Kept free of
// Next.js imports so it can be unit-tested.
import type { MailMessage } from "@semipress/extension-api";
import { DEFAULT_MAIL_THEME, createMailer, transportFromEnv, type Transport } from "@semipress/mail";
import type { SiteSettings } from "./site";

export type Mail = { configured: boolean; sendMail(message: MailMessage): Promise<{ id: string }> };

export const NO_MAIL: Mail = createMailer({
  from: null, replyTo: null, transport: null,
  site: { title: "", url: null, logoUrl: null, theme: DEFAULT_MAIL_THEME },
});

export function mailerFor(
  site: Pick<SiteSettings, "siteTitle" | "siteUrl" | "logoUrl" | "emailFrom" | "emailReplyTo" | "themeValues"> | null,
  env: Record<string, string | undefined> = process.env,
  transport?: Transport,
): Mail {
  if (!site) return NO_MAIL;
  const chosen = transport ? { transport, missing: [] } : transportFromEnv(env);
  return createMailer({
    from: site.emailFrom,
    replyTo: site.emailReplyTo,
    transport: chosen.transport,
    missing: chosen.missing,
    site: { title: site.siteTitle, url: site.siteUrl, logoUrl: site.logoUrl, theme: site.themeValues ?? DEFAULT_MAIL_THEME },
  });
}
```

`web/lib/extensions.ts`: add `mail?: Mail` to the options of `resolveTarget` and `dispatchApi` (import `{ NO_MAIL, type Mail } from "./mail"`), and build the context as:

```ts
  const mail = opts.mail ?? NO_MAIL;
  return {
    kind: "ok",
    target,
    ctx: {
      settings, params, searchParams: opts.searchParams, site: opts.site, supabase: opts.supabase,
      sendMail: (m) => mail.sendMail(m),
      mailConfigured: mail.configured,
    },
  };
```

In `dispatchApi`'s `catch`, log mail errors with their code so a misconfiguration is visible in the host's logs (the browser still gets the generic 500):

```ts
    console.error(`Extension "${opts.id}" failed on ${opts.method} ${where}:`, isMailError(err) ? `MailError ${err.code}: ${err.message}` : err);
```

(`import { isMailError } from "@semipress/extension-api";`)

`web/app/api/ext/[id]/[...path]/route.ts` and `web/app/ext/[id]/[...path]/page.tsx`: pass `mail: mailerFor(site)` (import from `@/lib/mail`) alongside `site`.

- [ ] **Step 4: Run the tests and the type-check**

Run: `cd packages/extension-api && npm test && cd ../../web && npm test && npx tsc --noEmit`
Expected: PASS; no type errors. Also run `cd packages/example-extension && npm test` (its context fixtures may need `sendMail`/`mailConfigured`; add `sendMail: async () => ({ id: "x" }), mailConfigured: false` where a `WebContext` literal is built).

- [ ] **Step 5: Check it builds**

Run: `cd web && npx next build` with no `.env.local` loaded (follow the scratch-copy approach in `documentation.md` if the build needs the database; never point it at the live project).
Expected: builds; `@semipress/mail` is not in any client chunk (`grep -r "api.resend.com" .next/static` finds nothing).

- [ ] **Step 6: Commit**

```bash
git add packages/extension-api web package-lock.json
git commit -s -m "feat(web): ctx.sendMail and mailConfigured for extension routes and pages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Studio Email section

**Files:**
- Modify: `studio/lib/site-form.ts`
- Test: `studio/test/site-form.test.ts`

**Interfaces:**
- Consumes: the `email.from` / `email.reply_to` schema fields (Task 3).

- [ ] **Step 1: Write the failing test**

Following the existing section tests in `studio/test/site-form.test.ts`:

```ts
test("Email has its own section after Newsletter", () => {
  const titles = SITE_SECTIONS.map((s) => s.title);
  assert.equal(titles[titles.indexOf("Newsletter") + 1], "Email");
  assert.deepEqual(SITE_SECTIONS.find((s) => s.title === "Email")!.fields, ["email.from", "email.reply_to"]);
});
```

(Use the file's actual export name for the section list.)

- [ ] **Step 2: Run it to see it fail**

Run: `cd studio && node --import tsx --test test/site-form.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

In `studio/lib/site-form.ts`, after the Newsletter section:

```ts
  { title: "Email", fields: ["email.from", "email.reply_to"] },
```

If the form's save step drops an empty mapping (it removes "blank fields and empty sections"), `email` disappears when both are blank, which is what we want. Check that a saved `site.yml` with only `email.from` keeps `email.reply_to` out.

- [ ] **Step 4: Run the Studio tests**

Run: `cd studio && npm test`
Expected: PASS. Run the Studio e2e only in a worktree with `STUDIO_E2E_PORT`/`STUDIO_E2E_DIR` set (see `documentation.md`), since another session may be running it.

- [ ] **Step 5: Commit**

```bash
git add studio
git commit -s -m "feat(studio): Email section in Site settings

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Docs

**Files:**
- Modify: `documentation.md`, `CLAUDE.md`, `roadmap.md`, `docs/specs/2026-12-10-extensions-platform-design.md` (§14d), `docs/specs/2026-12-10-email-sending-design.md` (status, `theme_values`)

- [ ] **Step 1: `documentation.md`**

Add an **Email** section (near the site.yml reference):

- What it is: the site can send one email at a time for installed extensions (for example a waitlist confirmation). Newsletters still go out from your provider, such as Substack. With no extension that sends mail, nothing is sent.
- Setup: create a Resend account; add and verify your domain (Resend shows the DNS records to add); create an API key with sending access, limited to that domain; set `RESEND_API_KEY` in the host's environment variables and redeploy; set `email.from` (and optionally `email.reply_to`) in `site.yml` or Studio → Site → Email; publish.
- Migration: apply `0017_site_setting_email.sql`; add it to the migrations list ("hosted project has 0001–0017 applied" once applied).
- Local work: without `RESEND_API_KEY`, `npm run dev` prints emails to the terminal and saves the HTML to a temp file; `MAIL_TRANSPORT=resend` with a key sends for real; `MAIL_TRANSPORT=log` forces printing.
- The layout: logo or title, theme colours and fonts (with fallbacks), the reason line and the site address.

In *Writing an extension*, a paragraph: `ctx.sendMail({ to, subject, html, text?, replyTo?, reason? })`, one recipient per call; check `ctx.mailConfigured` before promising an email; escape reader-supplied text with `escapeHtml`; catch errors with `isMailError(err)` and `err.code` (`not-configured`, `invalid`, `rejected`, `failed`); no retries; rate-limit your own forms.

- [ ] **Step 2: `CLAUDE.md`**

- Stack line: "Resend for transactional mail only: one email at a time through `ctx.sendMail` (`packages/mail`), in the publication's layout; sign-in links will use it when sign-in is built."
- Content-folder `site.yml` comment: add "email sender".
- Email v1 bullet: add that extensions send transactional mail with `ctx.sendMail`, one recipient per call; contact lists and sending to a list are not in v1.

- [ ] **Step 3: `roadmap.md`**

Under a fitting section (email/newsletter), add the spec's §9 items: sign-in emails through Resend's SMTP with templates from `renderMailLayout`; `sendMail` in Studio server handlers with the key in `cli/.env` passed through by `semi studio`; contact lists; sending to a list from the Studio only if newsletters leave the provider.

- [ ] **Step 4: Specs**

- Extensions spec §14d: replace the `ctx.sendMail` bullet's dependency with "Built ahead of reader context (see `2026-12-10-email-sending-design.md`); it doesn't need a signed-in reader."
- Email spec: `Status: built.`; in §1 add that `theme_values` (the theme's font names and colours, defaults filled) is stored alongside, because `site_setting` keeps the theme only as CSS.

- [ ] **Step 5: Commit**

```bash
git add documentation.md CLAUDE.md roadmap.md docs/specs
git commit -s -m "docs: email sending (setup, ctx.sendMail, roadmap)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After the tasks

- Run every suite: `packages/mail`, `packages/extension-api`, `packages/example-extension`, `cli` (local Postgres), `web`, `studio`.
- Merge `email-sending` into `main` locally; ask before pushing.
- Applying `0017` to the hosted database is the author's step (or on explicit request), before deploying the site.
