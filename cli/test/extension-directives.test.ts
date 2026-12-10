import { test } from "node:test";
import assert from "node:assert/strict";
import type { RegisteredExtension } from "@semipress/extension-api";
import helloMeta from "semipress-ext-hello";
import helloCli from "semipress-ext-hello/cli";
import { buildDirectiveRuntime, checkDirectives, directiveFingerprint } from "../src/extensions/directives.ts";
import { parseBody } from "../src/content/parse-markdown.ts";
import { renderHtml } from "../src/content/render-html.ts";
import { renderEmailHtml } from "../src/content/render-email.ts";
import { getSchema } from "../src/schema.ts";

const hello: RegisteredExtension = { id: "hello", package: "semipress-ext-hello", meta: helloMeta, cli: helloCli };
const boxed: RegisteredExtension = {
  id: "boxed",
  package: "ext-boxed",
  meta: { name: "Boxed" },
  cli: { directives: { box: { kind: "container", html: (_n, ctx) => `<aside class="box">${ctx.renderChildren()}</aside>`, email: () => null } } },
};
const enabledHello = (greeting = "Hi") => [{ id: "hello", ext: hello, folder: "hello/", settings: { greeting } }];

test("an enabled extension directive renders its HTML", () => {
  const runtime = buildDirectiveRuntime(enabledHello(), [hello], null);
  const html = renderHtml(parseBody('Before\n\n::greet{name="Ann"}\n'), new Map(), new Map(), runtime);
  assert.match(html, /<div data-semipress-widget="hello:greet"[^>]*><p class="hello-greet">Hi, Ann!<\/p><\/div>/);
});

test("a container directive can render its children", () => {
  const runtime = buildDirectiveRuntime([{ id: "boxed", ext: boxed, folder: "boxed/", settings: undefined }], [boxed], null);
  assert.match(renderHtml(parseBody(":::box\nInside **bold**\n:::\n"), new Map(), new Map(), runtime), /<aside class="box"><p>Inside <strong>bold<\/strong><\/p><\/aside>/);
});

test("a directive of an installed but disabled extension renders nothing and warns", () => {
  const runtime = buildDirectiveRuntime([], [hello], null);
  const tree = parseBody('::greet{name="Ann"}\n');
  assert.doesNotMatch(renderHtml(tree, new Map(), new Map(), runtime), /greet|Ann/);
  const warnings: string[] = [];
  checkDirectives(tree, runtime, "posts/a/post.md", (m, s) => warnings.push(`${s}: ${m}`));
  assert.deepEqual(warnings, ['posts/a/post.md: ::greet needs the extension "hello", which isn\'t turned on in site.yml, so it was left out.']);
});

test("checkDirectives reports an extension's own warnings", () => {
  const warnings: string[] = [];
  checkDirectives(parseBody("::greet\n"), buildDirectiveRuntime(enabledHello(), [hello], null), "pages/about.md", (m, s) => warnings.push(`${s}: ${m}`));
  assert.deepEqual(warnings, ['pages/about.md: ::greet has no name, so it greets "reader".']);
});

test("the email version uses the extension's Markdown fallback", () => {
  const html = renderEmailHtml({
    mode: "full",
    body: '::greet{name="Ann"}\n',
    summary: "",
    diagram: null,
    postUrl: "https://example.com/p/a",
    siteUrl: "https://example.com",
    siteTitle: "Example",
    diagramUrl: () => "",
    directives: buildDirectiveRuntime(enabledHello(), [hello], null),
  });
  assert.match(html, /<p>Hi, Ann!<\/p>/);
});

test("the fingerprint is empty without extension directives and follows settings", () => {
  const plain = parseBody("Just text\n");
  const used = parseBody('::greet{name="Ann"}\n');
  assert.equal(directiveFingerprint(plain, buildDirectiveRuntime(enabledHello(), [hello], null)), "");
  const a = directiveFingerprint(used, buildDirectiveRuntime(enabledHello("Hi"), [hello], null));
  const b = directiveFingerprint(used, buildDirectiveRuntime(enabledHello("Hey"), [hello], null));
  assert.notEqual(a, "");
  assert.notEqual(a, b);
});

test("ext is a reserved slug", () => {
  assert.ok(getSchema().reservedSlugs.includes("ext"));
});
