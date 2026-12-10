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
      if (typeof message.to !== "string") throw new MailError("invalid", '"to" must be one email address.');
      const to = message.to.trim();
      if (!ADDRESS_RE.test(to)) throw new MailError("invalid", '"to" must be one email address.');
      if (!message.subject?.trim()) throw new MailError("invalid", "The subject is empty.");
      if (/[\r\n]/.test(message.subject)) throw new MailError("invalid", "The subject can't contain line breaks.");
      if (!message.html?.trim()) throw new MailError("invalid", "The body is empty.");
      const footer = [message.reason, opts.site.url].filter(Boolean).join("\n\n");
      const text = [message.text ?? htmlToText(message.html), footer].filter(Boolean).join("\n\n");
      const ownReplyTo = typeof message.replyTo === "string" ? message.replyTo.trim() : message.replyTo;
      if (ownReplyTo && (typeof ownReplyTo !== "string" || !ADDRESS_RE.test(ownReplyTo))) {
        throw new MailError("invalid", '"replyTo" must be one email address.');
      }
      const replyTo = ownReplyTo || opts.replyTo || undefined;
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
