// cli/src/doctor/explain.ts
// A database connection error, in plain words, with what to do about it.
// Never returns the connection string or its password.

export type Explained = { detail: string; fix: string };

const codeOf = (err: unknown): string => String((err as { code?: unknown })?.code ?? "");
const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Remove the connection string, and its password, from a message. */
export function redact(text: string, dbUrl: string): string {
  let out = text.split(dbUrl).join("<SUPABASE_DB_URL>");
  let raw = "";
  try {
    raw = new URL(dbUrl).password;
  } catch {
    // not a URL: nothing more to remove
  }
  const forms = new Set([raw]);
  try {
    forms.add(decodeURIComponent(raw));
  } catch {
    // a literal % in the password: only the raw form
  }
  for (const form of forms) if (form.length >= 3) out = out.split(form).join("<password>");
  return out;
}

const UNREACHABLE = new Set(["ECONNREFUSED", "ETIMEDOUT", "CONNECT_TIMEOUT", "EHOSTUNREACH", "ENETUNREACH", "ECONNRESET", "EAI_AGAIN"]);

export function explainDbError(err: unknown, host: string, dbUrl: string): Explained {
  const code = codeOf(err);
  const message = messageOf(err);
  if (code === "28P01" || /password authentication failed/i.test(message)) {
    return {
      detail: "The database password in SUPABASE_DB_URL is wrong.",
      fix: "Copy the connection string again from the Supabase dashboard (Project Settings, then Database), or reset the database password there and update SUPABASE_DB_URL in cli/.env.",
    };
  }
  if (/tenant or user not found/i.test(message) || code === "28000") {
    return {
      detail: "The database user or project in SUPABASE_DB_URL isn't recognised.",
      fix: "Copy the connection string again from the Supabase dashboard. With the pooler, the user looks like postgres.<project-ref>.",
    };
  }
  if (code === "3D000") {
    return {
      detail: "The database name at the end of SUPABASE_DB_URL doesn't exist.",
      fix: "It is usually `postgres`. Copy the connection string again from the Supabase dashboard.",
    };
  }
  if (code === "ENOTFOUND") {
    const direct = /^db\..+\.supabase\.co$/.test(host);
    return {
      detail: `Couldn't find a database at ${host}.`,
      fix: direct
        ? "Your network may not support IPv6, which Supabase's direct connection needs. In the Supabase dashboard, copy the \"Session pooler\" connection string instead and put it in SUPABASE_DB_URL."
        : "Check the host name in SUPABASE_DB_URL against the connection string in the Supabase dashboard.",
    };
  }
  if (UNREACHABLE.has(code)) {
    return {
      detail: `Couldn't reach the database at ${host}.`,
      fix: "If your Supabase project is paused (free projects pause when unused), restore it in the dashboard. Otherwise check your internet connection; on a network without IPv6, use the \"Session pooler\" connection string.",
    };
  }
  return {
    detail: `Couldn't connect: ${redact(message, dbUrl)}`,
    fix: "Check SUPABASE_DB_URL against the connection string in the Supabase dashboard.",
  };
}
