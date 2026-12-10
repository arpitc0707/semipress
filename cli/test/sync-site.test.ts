// cli/test/sync-site.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import yaml from "js-yaml";
import { parseSiteYml, syncSite } from "../src/sync/sync-site.ts";
import { getSql } from "../src/db.ts";
import { ValidationError } from "../src/errors.ts";

const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);

after(async () => {
  if (RUN_DB_TESTS) await getSql().end();
});

test(
  "syncs site settings, renders bio markdown, reports unchanged on a repeat, and would-sync on a dry run after an edit",
  { skip: !RUN_DB_TESTS },
  async () => {
    // site_setting is a singleton (id = 1) — there's no disposable slug to
    // sync into the way sync-page.test.ts/sync-series.test.ts do. Snapshot
    // whatever is there before the test runs and restore it exactly
    // afterward (even if an assertion throws), so this test never leaves
    // live hero/nav/bio content overwritten with test fixtures.
    const sql = getSql();
    const [snapshot] = await sql`select * from site_setting where id = 1`;

    try {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-site-test-"));
      const siteFile = path.join(dir, "site.yml");
      const write = (headline: string) =>
        fs.writeFile(
          siteFile,
          yaml.dump({
            site_title: "Test Site",
            hero: { headline, subheadline: "A test subheadline" },
            nav: [{ label: "Series", href: "/series/test" }],
            footer: { copyright: "Test Site", links: [{ label: "About", href: "/about" }] },
            bio: "Written by [Test Author](https://example.com).",
            previous_site_url: "https://test.substack.com",
            site_url: "https://test.example/",
          }),
        );

      await write("Version One");
      const first = await syncSite(siteFile);
      assert.equal(first.action, "synced");

      const second = await syncSite(siteFile);
      assert.equal(second.action, "unchanged");

      await write("Version Two");
      const dryRun = await syncSite(siteFile, { dryRun: true });
      assert.equal(dryRun.action, "would-sync");

      const [row] = await sql`select site_title, hero_headline, creator_bio_html, nav, footer, previous_site_url, site_url from site_setting where id = 1`;
      assert.equal(row.site_title, "Test Site");
      assert.equal(row.hero_headline, "Version One");
      assert.equal(row.previous_site_url, "https://test.substack.com");
      assert.equal(row.site_url, "https://test.example");
      assert.match(row.creator_bio_html, /<a href="https:\/\/example\.com">Test Author<\/a>/);
      assert.deepEqual(row.nav, [{ label: "Series", href: "/series/test" }]);
      assert.deepEqual(row.footer, {
        copyright: "Test Site",
        links: [{ label: "About", href: "/about" }],
      });
    } finally {
      if (snapshot) {
        await sql`
          update site_setting set
            site_title = ${snapshot.site_title},
            hero_headline = ${snapshot.hero_headline},
            hero_subheadline = ${snapshot.hero_subheadline},
            nav = ${sql.json(snapshot.nav)},
            footer = ${sql.json(snapshot.footer)},
            creator_bio_md = ${snapshot.creator_bio_md},
            creator_bio_html = ${snapshot.creator_bio_html},
            description = ${snapshot.description},
            author = ${snapshot.author},
            home_label = ${snapshot.home_label},
            subscribe_url = ${snapshot.subscribe_url},
            previous_site_url = ${snapshot.previous_site_url},
            site_url = ${snapshot.site_url},
            empty_state = ${snapshot.empty_state},
            logo_url = ${snapshot.logo_url},
            icon_url = ${snapshot.icon_url},
            favicon_url = ${snapshot.favicon_url},
            content_hash = ${snapshot.content_hash},
            updated_at = ${snapshot.updated_at}
          where id = 1
        `;
      } else {
        await sql`delete from site_setting where id = 1`;
      }
    }
  },
);

test("rejects a site.yml missing required fields, even on a dry run", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-site-test-"));
  const siteFile = path.join(dir, "site.yml");
  await fs.writeFile(
    siteFile,
    yaml.dump({ hero: { headline: "x", subheadline: "y" }, nav: [], bio: "b" }),
  );
  await assert.rejects(() => syncSite(siteFile, { dryRun: true }), ValidationError);

  const badFooter = path.join(dir, "bad-footer.yml");
  await fs.writeFile(
    badFooter,
    yaml.dump({
      site_title: "T",
      hero: { headline: "x", subheadline: "y" },
      nav: [],
      bio: "b",
      footer: { links: [{ label: "About" }] },
    }),
  );
  await assert.rejects(() => syncSite(badFooter, { dryRun: true }), ValidationError);
});

test("rejects a previous_site_url with a path, even on a dry run", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-site-test-"));
  const siteFile = path.join(dir, "site.yml");
  await fs.writeFile(
    siteFile,
    yaml.dump({ site_title: "T", hero: { headline: "x" }, nav: [], bio: "b", previous_site_url: "https://test.substack.com/archive" }),
  );
  await assert.rejects(() => syncSite(siteFile, { dryRun: true }), /previous_site_url/);
});

test("rejects a link preview image that isn't PNG or JPG, even on a dry run", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-site-test-"));
  await fs.writeFile(path.join(dir, "share.svg"), "<svg/>");
  const siteFile = path.join(dir, "site.yml");
  await fs.writeFile(siteFile, yaml.dump({ site_title: "T", hero: { headline: "x" }, nav: [], bio: "b", images: { social: "share.svg" } }));
  await assert.rejects(() => syncSite(siteFile, { dryRun: true }), /images\.social.*\.png, \.jpg, \.jpeg/);
});

const yml = (extra: Record<string, unknown>) =>
  yaml.dump({ site_title: "T", hero: { headline: "x" }, ...extra });

test("email.from accepts an address or Name <address>", () => {
  for (const ok of ["hi@example.com", "Field Notes <hi@example.com>", '"Notes, Inc" <hi@example.com>']) {
    assert.equal(parseSiteYml(yml({ email: { from: ok } }), "site.yml").email?.from, ok);
  }
});

test("a malformed email.from or reply_to is a validation error naming the field", () => {
  assert.throws(() => parseSiteYml(yml({ email: { from: "hi at example" } }), "site.yml"), /"email\.from"/);
  assert.throws(() => parseSiteYml(yml({ email: { from: "A <a@b.com> <c@d.com>" } }), "site.yml"), /"email\.from"/);
  assert.throws(() => parseSiteYml(yml({ email: { from: "a@b.com", reply_to: "Me <me@b.com>" } }), "site.yml"), /"email\.reply_to"/);
  assert.throws(() => parseSiteYml(yml({ email: { reply_to: "me@b.com" } }), "site.yml"), /"email\.from"/);
});

test("email.from and reply_to round-trip, with the theme's values", { skip: !RUN_DB_TESTS }, async () => {
  const sql = getSql();
  const [snapshot] = await sql`select * from site_setting where id = 1`;
  try {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-site-test-"));
    const siteFile = path.join(dir, "site.yml");
    await fs.writeFile(
      siteFile,
      yaml.dump({
        site_title: "Test Site",
        hero: { headline: "Email test", subheadline: "s" },
        email: { from: "Field Notes <hi@example.com>", reply_to: "me@example.com" },
        theme: { colors: { accent: "#cc0000" } },
      }),
    );
    await syncSite(siteFile);
    const [row] = await sql`select email_from, email_reply_to, theme_values from site_setting where id = 1`;
    assert.equal(row.email_from, "Field Notes <hi@example.com>");
    assert.equal(row.email_reply_to, "me@example.com");
    assert.deepEqual(row.theme_values, {
      fonts: { heading: "Source Serif 4", body: "Inter" },
      colors: { text: "#1a1a1a", background: "#fdfcfa", accent: "#cc0000", muted: "#6b6b6b" },
    });
  } finally {
    if (snapshot) {
      await sql`
        update site_setting set
          site_title = ${snapshot.site_title},
          hero_headline = ${snapshot.hero_headline},
          hero_subheadline = ${snapshot.hero_subheadline},
          theme_css = ${snapshot.theme_css},
          email_from = ${snapshot.email_from},
          email_reply_to = ${snapshot.email_reply_to},
          theme_values = ${snapshot.theme_values === null ? null : sql.json(snapshot.theme_values)},
          content_hash = ${snapshot.content_hash},
          updated_at = ${snapshot.updated_at}
        where id = 1
      `;
    } else {
      await sql`delete from site_setting where id = 1`;
    }
  }
});

test("email.from: an unquoted display name with a comma is rejected; a quoted one is accepted", () => {
  assert.throws(() => parseSiteYml(yml({ email: { from: "Notes, Inc <hi@example.com>" } }), "site.yml"), /"email\.from"/);
  const ok = '"Notes, Inc" <hi@example.com>';
  assert.equal(parseSiteYml(yml({ email: { from: ok } }), "site.yml").email?.from, ok);
});
