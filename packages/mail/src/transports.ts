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
  if (mode === "log") {
    if (env.NODE_ENV === "production") {
      return { transport: null, missing: ["MAIL_TRANSPORT=resend (log isn't allowed in production)"] };
    }
    return { transport: logTransport(), missing: [] };
  }
  if (!key) return { transport: null, missing: ["RESEND_API_KEY"] };
  return { transport: resendTransport(key), missing: [] };
}
