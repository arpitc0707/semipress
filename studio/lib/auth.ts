// studio/lib/auth.ts
// The Studio can write files and publish, so only its own page may drive it.
// `semi studio` opens the browser with ?token=…; that becomes a
// SameSite=Strict, HttpOnly cookie. Writes must also come from the Studio's
// own origin, which stops other websites from calling localhost.
export const TOKEN_COOKIE = "semipress_studio";

export type AccessDecision =
  | { kind: "allow" }
  | { kind: "set-cookie"; redirectTo: string }
  | { kind: "deny"; reason: string };

const deny = (reason: string): AccessDecision => ({ kind: "deny", reason });

export const OLD_SESSION =
  "The Studio was restarted or this tab is from an old session. Open the new link `semi studio` printed. Copy any unsaved text first.";

const LOCAL_HOST = /^(127\.0\.0\.1|localhost):\d{1,5}$/;

export function decideAccess(
  req: {
    method: string;
    url: string;
    host: string | null;
    origin: string | null;
    cookieToken: string | undefined;
  },
  expectedToken: string | undefined,
): AccessDecision {
  if (!expectedToken) return deny("The Studio has no access token. Start it with `semi studio`.");
  // Only the Host header says which address the browser used; `url` may carry
  // a different host under `next dev`, so it is used for path and query only.
  if (!req.host || !LOCAL_HOST.test(req.host)) {
    return deny("Unexpected host. Open the Studio from the link `semi studio` printed.");
  }
  const selfOrigin = `http://${req.host}`;
  const url = new URL(req.url);
  // A sandboxed panel iframe has no origin, so its requests for its own
  // script and style files carry no cookie. Those files are the extension
  // package's public assets; reading them is all this allows.
  if ((req.method === "GET" || req.method === "HEAD") && url.pathname.startsWith("/ext-assets/")) return { kind: "allow" };
  const queryToken = url.searchParams.get("token");
  if (queryToken !== null) {
    if (queryToken !== expectedToken) return deny("This Studio link is invalid. Use the link `semi studio` printed.");
    url.searchParams.delete("token");
    // "//evil.com/x" would be read as a protocol-relative URL and leave the Studio.
    return { kind: "set-cookie", redirectTo: `${url.pathname.replace(/^[/\\]+/, "/")}${url.search}` };
  }
  if (req.cookieToken !== expectedToken) return deny(OLD_SESSION);
  const isWrite = req.method !== "GET" && req.method !== "HEAD";
  if (isWrite && req.origin !== selfOrigin) return deny("A request from another website was blocked.");
  return { kind: "allow" };
}
