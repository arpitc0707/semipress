import { test } from "node:test";
import assert from "node:assert/strict";
import { deniedPage } from "../lib/denied-page.ts";
import { OLD_SESSION } from "../lib/auth.ts";

test("the no-access page is a styled HTML page carrying the reason", () => {
  const html = deniedPage(OLD_SESSION);
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<title>Semipress Studio<\/title>/);
  assert.match(html, /The Studio was restarted or this tab is from an old session\./);
  // Backticked commands show as code.
  assert.match(html, /<code>semi studio<\/code>/);
});

test("the reason is escaped", () => {
  assert.match(deniedPage("a <b> & `c`"), /a &lt;b&gt; &amp; <code>c<\/code>/);
});
