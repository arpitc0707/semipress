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

export function decideAccess(
  req: { method: string; url: string; origin: string | null; cookieToken: string | undefined },
  expectedToken: string | undefined,
): AccessDecision {
  if (!expectedToken) return deny("The Studio has no access token. Start it with `semi studio`.");
  const url = new URL(req.url);
  const queryToken = url.searchParams.get("token");
  if (queryToken !== null) {
    if (queryToken !== expectedToken) return deny("This Studio link is invalid. Use the link `semi studio` printed.");
    url.searchParams.delete("token");
    return { kind: "set-cookie", redirectTo: url.toString() };
  }
  if (req.cookieToken !== expectedToken) return deny("Open the Studio from the link `semi studio` printed.");
  const isWrite = req.method !== "GET" && req.method !== "HEAD";
  if (isWrite && req.origin !== url.origin) return deny("A request from another website was blocked.");
  return { kind: "allow" };
}
