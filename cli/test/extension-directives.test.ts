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
import { ValidationError } from "../src/errors.ts";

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

const broken: RegisteredExtension = {
  id: "broken",
  package: "ext-broken",
  meta: { name: "Broken" },
  cli: {
    directives: {
      oops: {
        kind: "leaf",
        html: () => {
          throw new Error("html blew up");
        },
        email: () => {
          throw new Error("email blew up");
        },
        check: () => {
          throw new Error("check blew up");
        },
      },
    },
  },
};
const brokenRuntime = () => buildDirectiveRuntime([{ id: "broken", ext: broken, folder: "broken/", settings: undefined }], [broken], null);
const emailOf = (body: string, directives: ReturnType<typeof buildDirectiveRuntime>) =>
  renderEmailHtml({ mode: "full", body, summary: "", diagram: null, postUrl: "https://example.com/p/a", siteUrl: "https://example.com", siteTitle: "Example", diagramUrl: () => "", directives });

test("a throwing extension directive fails with a validation error naming the extension, directive and file", () => {
  const tree = parseBody("::oops\n");
  const named = (what: RegExp, file = true) => (err: unknown) =>
    err instanceof ValidationError && /"broken"/.test(err.message) && /::oops/.test(err.message) && what.test(err.message) && (!file || /posts\/a\/post\.md/.test(err.message));
  assert.throws(() => renderHtml(tree, new Map(), new Map(), brokenRuntime(), "posts/a/post.md"), named(/html blew up/));
  assert.throws(() => checkDirectives(tree, brokenRuntime(), "posts/a/post.md", () => {}), named(/check blew up/));
  assert.throws(() => emailOf("::oops\n", brokenRuntime()), named(/email blew up/, false));
});

test("extension email fallbacks that keep producing directives stop after a few levels", () => {
  const loop: RegisteredExtension = {
    id: "loop",
    package: "ext-loop",
    meta: { name: "Loop" },
    cli: { directives: { again: { kind: "leaf", html: () => "", email: () => "Text\n\n::again\n" } } },
  };
  const runtime = buildDirectiveRuntime([{ id: "loop", ext: loop, folder: "loop/", settings: undefined }], [loop], null);
  const html = emailOf("::again\n", runtime);
  const count = html.split("<p>Text</p>").length - 1;
  assert.ok(count >= 1 && count <= 5, `rendered ${count} levels`);
});
