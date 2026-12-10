import { test } from "node:test";
import assert from "node:assert/strict";
import type { RegisteredExtension } from "@semipress/extension-api";
import { dispatchApi, missingSecrets, toSearchParams, type SettingsLookup } from "../lib/extensions.ts";

const ext: RegisteredExtension = {
  id: "hello",
  package: "semipress-ext-hello",
  meta: { name: "Hello", secrets: [{ name: "HELLO_API_KEY", required: true, description: "" }, { name: "HELLO_OPTIONAL", required: false, description: "" }] },
  web: {
    api: {
      greeting: { GET: (_req, ctx) => Response.json({ settings: ctx.settings, params: ctx.params, q: ctx.searchParams.get("q") }) },
      boom: { GET: () => { throw new Error("secret detail"); } },
    },
  },
};

const on: SettingsLookup = async () => ({ enabled: true, settings: { greeting: "Hi" } });
const off: SettingsLookup = async () => ({ enabled: false, settings: undefined });
const site = { siteTitle: "T", siteUrl: null };
const call = (path: string[], opts: { method?: "GET" | "POST"; lookup?: SettingsLookup; env?: Record<string, string>; id?: string } = {}) =>
  dispatchApi({
    registry: [ext],
    id: opts.id ?? "hello",
    path,
    method: opts.method ?? "GET",
    request: new Request("http://x/api/ext/hello/" + path.join("/") + "?q=1"),
    lookup: opts.lookup ?? on,
    site,
    supabase: {},
    env: opts.env ?? { HELLO_API_KEY: "k" },
  });

test("missingSecrets lists only required secrets that aren't set", () => {
  assert.deepEqual(missingSecrets(ext, {}), ["HELLO_API_KEY"]);
  assert.deepEqual(missingSecrets(ext, { HELLO_API_KEY: "k" }), []);
});

test("a route gets settings, the rest of the path and the query", async () => {
  const res = await call(["greeting", "a", "b"]);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { settings: { greeting: "Hi" }, params: ["a", "b"], q: "1" });
});

test("unknown extension, unknown route and a disabled extension are 404", async () => {
  assert.equal((await call(["greeting"], { id: "nope" })).status, 404);
  assert.equal((await call(["missing"])).status, 404);
  assert.equal((await call(["greeting"], { lookup: off })).status, 404);
});

test("a method the route doesn't handle is 405", async () => {
  assert.equal((await call(["greeting"], { method: "POST" })).status, 405);
});

test("a missing required secret is 503", async () => {
  const res = await call(["greeting"], { env: {} });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: "This feature is unavailable right now." });
});

test("a thrown error is a 500 without its details", async () => {
  const res = await call(["boom"]);
  assert.equal(res.status, 500);
  assert.doesNotMatch(await res.text(), /secret detail/);
});

test("toSearchParams keeps repeated keys", () => {
  assert.equal(toSearchParams({ a: "1", b: ["2", "3"], c: undefined }).toString(), "a=1&b=2&b=3");
});
