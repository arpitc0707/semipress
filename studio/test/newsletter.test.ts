import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildNewsletter, diagramPngUrl } from "../lib/newsletter.ts";

const POST = [
  "---",
  "title: Why schemas",
  "subtitle: Start with the data",
  "slug: why-schemas",
  "summary: Schemas come first.",
  "status: published",
  "---",
  "",
  "Intro with [about](/about).",
  "",
  '::diagram{src="diagrams/erd/users.html" alt="Users" caption="The users table"}',
  "",
].join("\n");

async function contentDir(post = POST, site = "site_title: Semis\nsite_url: https://semis.example/\nhero:\n  headline: H\n") {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-newsletter-"));
  await fs.writeFile(path.join(dir, "site.yml"), site);
  await fs.mkdir(path.join(dir, "posts", "why-schemas"), { recursive: true });
  await fs.writeFile(path.join(dir, "posts", "why-schemas", "post.md"), post);
  return dir;
}

const online = { supabaseUrl: "https://abc.supabase.co", checkOnline: async () => true };

test("a diagram's PNG URL is where semi publish uploads it", () => {
  assert.equal(
    diagramPngUrl("https://abc.supabase.co/", "diagrams/erd/users table.html"),
    "https://abc.supabase.co/storage/v1/object/public/diagrams/erd/users%20table.html.png",
  );
});

test("the teaser uses the summary, the first diagram and a link to the post", async () => {
  const email = await buildNewsletter(await contentDir(), "why-schemas", { mode: "teaser" }, online);
  assert.equal(email.title, "Why schemas");
  assert.equal(email.subtitle, "Start with the data");
  assert.equal(email.diagram, "diagrams/erd/users.html");
  assert.deepEqual(email.warnings, []);
  assert.equal(
    email.html,
    "<p>Schemas come first.</p>\n" +
      '<figure style="text-align:center"><img src="https://abc.supabase.co/storage/v1/object/public/diagrams/erd/users.html.png" alt="Users"><figcaption style="text-align:center"><em>The users table</em></figcaption></figure>\n' +
      '<p><a href="https://semis.example/p/why-schemas">Read the full post →</a></p>',
  );
  const none = await buildNewsletter(await contentDir(), "why-schemas", { mode: "teaser", diagram: null }, online);
  assert.doesNotMatch(none.html, /<img/);
});

test("the full post makes links absolute and ends with a link to the site", async () => {
  const email = await buildNewsletter(await contentDir(), "why-schemas", { mode: "full" }, online);
  assert.match(email.html, /<a href="https:\/\/semis\.example\/about">about<\/a>/);
  assert.match(email.html, /<a href="https:\/\/semis\.example\/p\/why-schemas">Read this on Semis<\/a><\/p>$/);
});

test("warns about a draft, a missing summary, offline diagrams and a missing site address", async () => {
  const draft = POST.replace("status: published", "status: draft").replace("summary: Schemas come first.\n", "");
  const dir = await contentDir(draft, "site_title: Semis\nhero:\n  headline: H\n");
  const email = await buildNewsletter(dir, "why-schemas", { mode: "teaser" }, { supabaseUrl: "https://abc.supabase.co", checkOnline: async () => false });
  assert.equal(email.siteUrl, null);
  const text = email.warnings.join("\n");
  assert.match(text, /Site address/);
  assert.match(text, /isn't published yet/);
  assert.match(text, /no Summary or search description/);
  assert.match(text, /aren't online yet; choose Update site first: diagrams\/erd\/users\.html/);
  const noSupabase = await buildNewsletter(dir, "why-schemas", { mode: "full" }, { supabaseUrl: "", checkOnline: async () => true });
  assert.match(noSupabase.warnings.join("\n"), /SUPABASE_URL/);
});

test("warns that tables go out as lists, whatever the alignment row looks like", async () => {
  for (const delimiter of ["| :-: | :-: |", "|---|---|", "--- | ---", "| :--- | ---: |"]) {
    const post = POST + `\n| Symbol | Meaning |\n${delimiter}\n| Two bars | Exactly one |\n`;
    const full = await buildNewsletter(await contentDir(post), "why-schemas", { mode: "full" }, online);
    assert.match(full.warnings.join("\n"), /no tables/, delimiter);
    assert.match(full.html, /<li><strong>Two bars<\/strong>: Exactly one<\/li>/, delimiter);
  }
  const plain = await buildNewsletter(await contentDir(POST + "\n---\n\nAfter a rule.\n"), "why-schemas", { mode: "full" }, online);
  assert.doesNotMatch(plain.warnings.join("\n"), /no tables/);
  const teaser = await buildNewsletter(await contentDir(POST + "\n| A | B |\n|---|---|\n| 1 | 2 |\n"), "why-schemas", { mode: "teaser" }, online);
  assert.doesNotMatch(teaser.warnings.join("\n"), /no tables/);
});
