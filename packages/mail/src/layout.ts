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
