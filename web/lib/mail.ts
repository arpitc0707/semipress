// web/lib/mail.ts
// Builds the mailer an extension route or page gets as ctx.sendMail, from
// site.yml's email settings and the host's RESEND_API_KEY. Kept free of
// Next.js imports so it can be unit-tested.
import type { MailMessage } from "@semipress/extension-api";
import { DEFAULT_MAIL_THEME, createMailer, transportFromEnv, type Transport } from "@semipress/mail";
import type { SiteSettings } from "./site";

export type Mail = { configured: boolean; sendMail: (message: MailMessage) => Promise<{ id: string }> };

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
