# Email sending

Status: built. Date: 2026-12-10.

## Goal

Let the core send one email at a time through Resend, in the publication's
own look, and offer that to extensions as `ctx.sendMail`. The first user is a
waitlist (a confirmation when someone joins); later ones are @mention alerts,
answers to questions and receipts.

Newsletters stay on the external provider (Substack in the examples). This is
transactional mail only: one recipient per message, sent because a reader
did something.

## Order

Email comes before reader sign-in (Supabase Auth). Magic links are emails,
and Supabase's built-in sender is for testing only (a few messages an hour,
to the project's own team), so sign-in needs a real sender anyway. Building
this first means the Resend account and verified domain already exist when
sign-in is built, and sign-in reuses the layout (§4) for its email templates.
The waitlist, the nearest need, is anonymous and needs only this.

## Scope

In: `email` settings in `site.yml`; a `RESEND_API_KEY` secret on the host; a
new workspace package `packages/mail` (layout, plain-text conversion,
transports, `createMailer`); `ctx.sendMail` in the site's extension context;
a log transport for local development; Studio Site fields; docs.

Not in (see §9): contact lists, sending to a list, a send log table, retries,
rate limits, sign-in emails (built with sign-in), Studio server handlers'
`sendMail` (built with §14a of the extensions spec).

## 1. Settings

`site.yml`:

```yaml
email:
  from: "Semitechnicals <hello@semitechnicals.com>"
  reply_to: "arpit@example.com"     # optional
```

- `from` is a display name and address (`Name <address>`) or a bare address.
  The address's domain must be verified in Resend; Semipress can't check
  that, so Resend's error says so on the first send (§6).
- `reply_to` is optional; replies go to `from` when it's absent.
- `semi publish` validates both (a well-formed address, at most one `<...>`)
  and syncs them to `site_setting` as `email_from` and `email_reply_to`
  (one migration, the next free number). Like the rest of `site_setting`
  they are publicly readable; a sender address is public anyway, and the
  docs say not to put anything private there.
- `theme_values` (the theme's font names and colours, defaults filled in) is
  stored alongside in `site_setting`, in the same migration, because
  `theme_css` keeps the theme only as CSS and the layout needs the values.
- `semi schema` and the Studio's Site screen list them in a new **Email**
  section, with the hint: "Emails the site sends (for example a waitlist
  confirmation) come from this address. Verify its domain in Resend first.
  Newsletters still go out from Substack."

## 2. The secret

`RESEND_API_KEY` lives only in the host's environment (and `web/.env.local`
for local work), never in `site.yml`, the database or Git. It's a core
secret, so it has no extension prefix.

Mail is **configured** when both `email_from` and `RESEND_API_KEY` are set.

## 3. `packages/mail`

A workspace package with no runtime dependencies (it calls Resend's HTTP API
with `fetch`). It runs on the server only; nothing in it is imported by
browser code.

```ts
type Message = {
  to: string;                 // exactly one address
  subject: string;
  html: string;               // the body only; the layout wraps it (§4)
  text?: string;              // plain-text body; derived from html when absent
  replyTo?: string;           // overrides site.yml's reply_to for this message
  reason?: string;            // footer line: why the reader got this
};

type Transport = (email: {
  from: string; to: string; replyTo?: string;
  subject: string; html: string; text: string;
}) => Promise<{ id: string }>;

createMailer(opts: {
  from: string | null;
  replyTo: string | null;
  site: MailSite;             // title, url, logo URL, theme (§4)
  transport: Transport | null;
  missing?: string[];         // extra setup that's missing, named in not-configured
}): { configured: boolean; sendMail(message: Message): Promise<{ id: string }> };

resendTransport(apiKey: string, fetchImpl?: typeof fetch): Transport;
logTransport(write?: (line: string) => void, dir?: string): Transport;   // §7
renderMailLayout(opts: { site: MailSite; body: string; reason?: string }): string;
htmlToText(html: string): string;
```

- `sendMail` checks the message (see `invalid` in §6), wraps the body in the layout, adds the
  site address to the plain text's footer, and calls the transport.
- One recipient per call is deliberate: it keeps this transactional and out
  of newsletter territory.
- `resendTransport` POSTs to Resend's send-email endpoint with the key as a
  bearer token and returns Resend's message id.

## 4. Layout

`renderMailLayout` turns a body into a complete email:

- **Header:** the logo image (the uploaded `images.logo` URL) when there is
  one, otherwise the site title as text. Linked to the site address.
- **Body:** the extension's HTML. Links use the theme's accent colour, text
  the theme's text colour, on a white card over the theme's background
  colour.
- **Footer:** the `reason` line when given, then the site address as a link,
  in the muted colour.
- **Fonts:** the theme's font names first, then a safe fallback stack (serif
  for a serif heading font, otherwise system sans). Custom font files aren't
  embedded; most mail apps ignore them.
- Table-based HTML with inline styles and a 600 px maximum width, so Gmail,
  Outlook and Apple Mail render it the same. Values from `site.yml` are
  HTML-escaped; the body is trusted (it comes from extension code, not
  readers), but extensions must escape reader-supplied text they put in it,
  and the docs say so.
- **Reusable by sign-in.** The function takes a body string and nothing
  Resend-specific, so sign-in can later render Supabase Auth's templates
  with a body that contains Supabase's placeholders (for example
  `{{ .ConfirmationURL }}`), and the layout passes them through untouched.

`htmlToText` keeps link targets (`text (https://...)`), turns paragraphs and
line breaks into blank lines and newlines, list items into `- ` lines, and
drops everything else.

## 5. In the site's extension context

`WebContext` (in `@semipress/extension-api`) gains:

```ts
sendMail: (message: Message) => Promise<{ id: string }>;
mailConfigured: boolean;
```

The extension route and page build one mailer per request from the email
settings (`email_from`, `email_reply_to`, title, address, logo, theme) and the
environment, and passes it into the context for extension API routes and
pages. Extensions can check `mailConfigured` to decide, for example, whether
to promise a confirmation email.

The site reads the email settings in their own query (`getMailSettings`,
`web/lib/mail-settings.ts`), and only when an extension route or page runs, so
ordinary pages never touch the migration 0017 columns. Before 0017 is applied
that query fails, the site logs one line and mail counts as not set up.

## 6. Errors

`sendMail` throws a `MailError` with a `code`:

- `not-configured`: `email.from` or `RESEND_API_KEY` is missing. The message
  names which.
- `invalid`: the message failed a check: `to` isn't a string or isn't one
  address (no comma or semicolon; the error never repeats the address),
  `replyTo` is set but isn't one address (an empty or blank `replyTo` counts
  as absent and the site's reply-to is used), the subject is empty or
  contains a line break, or the body is empty.
- `rejected`: Resend refused it (for example an unverified domain or a bad
  key). The error carries Resend's status and message.
- `failed`: the request didn't complete (network error or timeout, 10 s).

The core logs an uncaught error on the server with the extension id and
`MailError <code>: <message>`, and answers a generic 500. An error the
extension catches isn't logged for it. An extension decides what the reader
sees; no details of an uncaught error reach the browser.

No retries: an extension that wants one retries itself.

## 7. Local development and tests

- The transport is chosen by `MAIL_TRANSPORT`: `resend` (the default when
  `RESEND_API_KEY` is set) or `log` (the default when it isn't, in
  development only). `log` prints the headers and plain text to the server
  console, saves the finished HTML to a file in the system temp folder
  (printing its path, so you can open it in a browser) and returns a fake id,
  so an extension can be tried without a Resend account. `log` is not allowed
  in production: `MAIL_TRANSPORT=log` there is `not-configured`, and so is a
  missing key. Nothing silently prints in production.
- Tests never call Resend:
  - `packages/mail`: the layout (logo vs title, escaping, reason line, theme
    colours, placeholders passed through), `htmlToText`, message checks,
    `not-configured` naming the missing piece, and `resendTransport`'s
    request (URL, headers, JSON body) and error mapping against a stubbed
    `fetch`.
  - CLI: `email.from`/`reply_to` validation and round trip through
    `site_setting` (local Postgres, as for other DB tests).
  - Site: an extension API route calling `ctx.sendMail` with a fake
    transport; `mailConfigured` false without the key.
  - Studio: the Email section renders and saves.
- The example extension (`hello`) gains no mail code; a test-only extension
  fixture exercises `sendMail`.

## 8. Docs

- `documentation.md`: an **Email** section: creating a Resend account,
  verifying the domain (the DNS records Resend shows), setting
  `RESEND_API_KEY` on the host, `email.from`/`reply_to`, `MAIL_TRANSPORT=log`
  for local work, and what the site sends (only what installed extensions
  send). A paragraph in *Writing an extension* on `ctx.sendMail`, escaping
  reader text, and handling `MailError`.
- `CLAUDE.md`: the Resend line says it sends one transactional email at a
  time through `ctx.sendMail`, and that sign-in emails will use it when
  sign-in is built; `email` joins the `site.yml` line.
- Extensions spec §14d: `sendMail` is built ahead of reader context and does
  not depend on it.

## 9. Later (roadmap)

- **Sign-in emails:** Supabase Auth sending through Resend's SMTP, with
  templates generated from `renderMailLayout` (built with sign-in).
- **`sendMail` in Studio server handlers** (with extensions §14a). The
  Studio runs on the author's machine, not the host, so it gets the key the
  way it already gets the database credentials: `RESEND_API_KEY` goes in
  `cli/.env`, and `semi studio` passes it to the Studio alongside
  `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL`
  (optional, unlike those). The Studio then calls Resend directly with the
  same `createMailer` and layout. The docs recommend a separate Resend key
  for the machine and the host, each limited to sending (and to the
  publication's domain), so either can be revoked alone. Without the key,
  anything in the Studio that sends shows "Email isn't set up: add
  RESEND_API_KEY to cli/.env" and sends nothing (no log transport in the
  Studio). Rejected alternatives: the Studio asking the site to send (needs
  a shared secret on both sides plus a public endpoint to protect) and
  storing the key in Supabase (secrets stay out of the database).
- **Contact lists:** adding people to a Resend list (for example a waitlist)
  so the author can email them all from Resend's dashboard.
- **Sending to a list from the Studio,** and the `subscriber`/`email_send`
  tables, only if newsletters leave the external provider.
