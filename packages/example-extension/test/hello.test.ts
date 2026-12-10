import { test } from "node:test";
import assert from "node:assert/strict";
import meta from "../src/index.ts";
import cli from "../src/cli.ts";

const ctx = (greeting = "Hi") => ({ settings: { greeting }, siteUrl: null, renderChildren: () => "" });
const node = (attributes: Record<string, string>) => ({ name: "greet", kind: "leaf" as const, attributes, children: [] });

test("settings default to Hello and reject a non-string greeting", () => {
  assert.deepEqual(meta.parseSettings!(undefined), { greeting: "Hello" });
  assert.deepEqual(meta.parseSettings!({ greeting: "Hi" }), { greeting: "Hi" });
  assert.throws(() => meta.parseSettings!({ greeting: 3 }), (err: Error & { field?: string }) => err.field === "greeting");
  assert.throws(() => meta.parseSettings!(["x"]), (err: Error & { field?: string }) => err.field === "settings");
});

test("::greet renders a widget marker with an escaped fallback", () => {
  const html = cli.directives!.greet.html(node({ name: "<Ann>" }), ctx());
  assert.match(html, /data-semipress-widget="hello:greet"/);
  assert.match(html, /<p class="hello-greet">Hi, &lt;Ann&gt;!<\/p>/);
});

test("::greet has a Markdown email fallback and warns without a name", () => {
  assert.equal(cli.directives!.greet.email(node({ name: "Ann" }), ctx()), "Hi, Ann!");
  assert.equal(cli.directives!.greet.check!(node({ name: "Ann" }), ctx()), undefined);
  assert.match(cli.directives!.greet.check!(node({}), ctx()) ?? "", /no name/);
});
