import { test } from "node:test";
import assert from "node:assert/strict";
import { decideAccess } from "../lib/auth.ts";

const HOST = "127.0.0.1:4000";
const BASE = `http://${HOST}`;
const req = (over: Partial<Parameters<typeof decideAccess>[0]> = {}) => ({
  method: "GET",
  url: `${BASE}/`,
  host: HOST as string | null,
  origin: null as string | null,
  cookieToken: undefined as string | undefined,
  ...over,
});

test("denies everything when the Studio has no token", () => {
  assert.equal(decideAccess(req({ cookieToken: "x" }), undefined).kind, "deny");
});

test("a correct ?token sets the cookie and redirects to the clean relative path", () => {
  const d = decideAccess(req({ url: `${BASE}/posts/a?token=secret` }), "secret");
  assert.deepEqual(d, { kind: "set-cookie", redirectTo: "/posts/a" });
});

test("query params other than token survive the redirect", () => {
  const d = decideAccess(req({ url: `${BASE}/?token=secret&x=1` }), "secret");
  assert.deepEqual(d, { kind: "set-cookie", redirectTo: "/?x=1" });
});

test("a wrong ?token is denied", () => {
  assert.equal(decideAccess(req({ url: `${BASE}/?token=nope` }), "secret").kind, "deny");
});

test("requests without the cookie are denied", () => {
  assert.equal(decideAccess(req(), "secret").kind, "deny");
});

test("GET with the cookie is allowed", () => {
  assert.equal(decideAccess(req({ cookieToken: "secret" }), "secret").kind, "allow");
});

test("a write from another origin is denied even with the cookie", () => {
  const d = decideAccess(req({ method: "POST", cookieToken: "secret", origin: "https://evil.example" }), "secret");
  assert.equal(d.kind, "deny");
});

test("a write from the Studio's own origin is allowed", () => {
  const d = decideAccess(req({ method: "PUT", cookieToken: "secret", origin: BASE }), "secret");
  assert.equal(d.kind, "allow");
});

test("url host is ignored: Host 127.0.0.1 with a localhost url still allows a write", () => {
  const d = decideAccess(
    req({ method: "PUT", url: "http://localhost:4000/api/posts/a", cookieToken: "secret", origin: BASE }),
    "secret",
  );
  assert.equal(d.kind, "allow");
});

test("localhost host with a matching origin is allowed", () => {
  const d = decideAccess(
    req({ method: "POST", host: "localhost:4000", cookieToken: "secret", origin: "http://localhost:4000" }),
    "secret",
  );
  assert.equal(d.kind, "allow");
});

test("an unexpected host is denied even with the cookie", () => {
  const d = decideAccess(req({ host: "evil.example", cookieToken: "secret" }), "secret");
  assert.equal(d.kind, "deny");
  const d2 = decideAccess(req({ host: "evil.example:4000", cookieToken: "secret" }), "secret");
  assert.equal(d2.kind, "deny");
});

test("a missing host is denied", () => {
  assert.equal(decideAccess(req({ host: null, cookieToken: "secret" }), "secret").kind, "deny");
});

test("a write with a null origin is denied", () => {
  const d = decideAccess(req({ method: "POST", cookieToken: "secret", origin: null }), "secret");
  assert.equal(d.kind, "deny");
});

test("a path with leading slashes cannot redirect off the Studio", () => {
  const d = decideAccess(req({ url: `${BASE}//evil.com/x?token=secret` }), "secret");
  assert.deepEqual(d, { kind: "set-cookie", redirectTo: "/evil.com/x" });
  const e = decideAccess(req({ url: `${BASE}///evil.com?token=secret&x=1` }), "secret");
  assert.deepEqual(e, { kind: "set-cookie", redirectTo: "/evil.com?x=1" });
});

test("panel files can be fetched without the cookie, but only with GET", () => {
  assert.deepEqual(decideAccess(req({ url: `${BASE}/ext-assets/hello/index.html` }), "tok"), { kind: "allow" });
  assert.equal(decideAccess(req({ method: "POST", url: `${BASE}/ext-assets/hello/index.html`, origin: BASE }), "tok").kind, "deny");
  assert.equal(decideAccess(req({ url: `${BASE}/ext/hello` }), "tok").kind, "deny");
  assert.equal(decideAccess(req({ url: `${BASE}/ext-assets/hello/index.html`, host: "evil.com:80" }), "tok").kind, "deny");
});
