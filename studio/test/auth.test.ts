import { test } from "node:test";
import assert from "node:assert/strict";
import { decideAccess } from "../lib/auth.ts";

const BASE = "http://127.0.0.1:4000";
const req = (over: Partial<Parameters<typeof decideAccess>[0]> = {}) => ({
  method: "GET",
  url: `${BASE}/`,
  origin: null,
  cookieToken: undefined,
  ...over,
});

test("denies everything when the Studio has no token", () => {
  assert.equal(decideAccess(req({ cookieToken: "x" }), undefined).kind, "deny");
});

test("a correct ?token sets the cookie and redirects to the clean URL", () => {
  const d = decideAccess(req({ url: `${BASE}/posts/a?token=secret` }), "secret");
  assert.deepEqual(d, { kind: "set-cookie", redirectTo: `${BASE}/posts/a` });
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
