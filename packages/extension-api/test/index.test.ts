import { test } from "node:test";
import assert from "node:assert/strict";
import { ID_RE, isMailError, SettingsError, escapeHtml, parseWidgetMarker, secretPrefix, settingsError, tablePrefix, widgetHtml } from "../src/index.ts";

test("ids are lowercase words joined by single hyphens", () => {
  for (const ok of ["hello", "my-ext", "a1"]) assert.ok(ID_RE.test(ok), ok);
  for (const bad of ["Hello", "my_ext", "-a", "a-", "a--b", ""]) assert.ok(!ID_RE.test(bad), bad);
});

test("secret and table prefixes come from the id", () => {
  assert.equal(secretPrefix("hello"), "HELLO_");
  assert.equal(secretPrefix("my-ext"), "MY_EXT_");
  assert.equal(tablePrefix("my-ext"), "ext_my_ext_");
});

test("settingsError carries the field", () => {
  const err = settingsError("greeting", "expected a string");
  assert.ok(err instanceof SettingsError);
  assert.equal(err.field, "greeting");
  assert.equal(err.message, "expected a string");
});

test("escapeHtml escapes the five special characters", () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});

test("a widget marker round-trips its props, even with quotes and tags", () => {
  const html = widgetHtml("hello", "greet", { name: `O'Brien "<b>"` }, "<p>fallback</p>");
  assert.match(html, /^<div data-semipress-widget="hello:greet" data-props="[^"]*"><p>fallback<\/p><\/div>$/);
  const props = html.match(/data-props="([^"]*)"/)![1]
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  assert.deepEqual(parseWidgetMarker("hello:greet", props), { id: "hello", name: "greet", props: { name: `O'Brien "<b>"` } });
});

test("parseWidgetMarker rejects malformed markers", () => {
  assert.equal(parseWidgetMarker(null, "{}"), null);
  assert.equal(parseWidgetMarker("nocolon", "{}"), null);
  assert.equal(parseWidgetMarker("hello:greet", "not json"), null);
  assert.equal(parseWidgetMarker("hello:greet", "[1]"), null);
  assert.deepEqual(parseWidgetMarker("hello:greet", null), { id: "hello", name: "greet", props: {} });
});

test("isMailError recognises a MailError by name and code", () => {
  const err = Object.assign(new Error("x"), { name: "MailError", code: "rejected" });
  assert.ok(isMailError(err));
  assert.ok(!isMailError(new Error("x")));
  assert.ok(!isMailError("MailError"));
});
