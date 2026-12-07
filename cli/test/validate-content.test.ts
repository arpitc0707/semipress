// cli/test/validate-content.test.ts
// The checks shared by the sync and the Studio: optional site.yml fields,
// pages, series, and the schema's form labels. No database needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import yaml from "js-yaml";
import { parseSiteYml } from "../src/sync/sync-site.ts";
import { validatePage } from "../src/sync/sync-page.ts";
import { validateSeries } from "../src/sync/sync-series.ts";
import { getSchema } from "../src/schema.ts";
import { ValidationError } from "../src/errors.ts";

const isValidation = (pattern: RegExp) => (err: Error) => err instanceof ValidationError && pattern.test(err.message);

test("hero.subheadline, nav and creator_bio are optional but still type-checked", () => {
  const data = parseSiteYml(yaml.dump({ site_title: "T", hero: { headline: "H" } }), "site.yml");
  assert.equal(data.nav, undefined);
  assert.equal(data.bio, undefined);
  assert.throws(() => parseSiteYml(yaml.dump({ site_title: "T", hero: { headline: "H" }, nav: "About" }), "site.yml"), isValidation(/"nav"/));
  assert.throws(() => parseSiteYml(yaml.dump({ site_title: "T", hero: { headline: "H" }, bio: 3 }), "site.yml"), isValidation(/"bio"/));
  assert.throws(() => parseSiteYml(yaml.dump({ site_title: "T", hero: { headline: "H", subheadline: [] } }), "site.yml"), isValidation(/"hero\.subheadline"/));
  assert.throws(() => parseSiteYml(yaml.dump({ site_title: "T" }), "site.yml"), isValidation(/"hero\.headline"/));
});

test("validatePage checks the slug and refuses reserved ones", () => {
  assert.equal(validatePage({ slug: "about", title: "About" }, "pages/about.md"), "about");
  assert.throws(() => validatePage({ slug: "About Me" }, "pages/about.md"), isValidation(/Invalid or missing slug/));
  assert.throws(() => validatePage({ slug: "feed" }, "pages/feed.md"), isValidation(/reserved/));
});

test("validateSeries checks slug, title and blurb", () => {
  assert.deepEqual(validateSeries({ slug: "s", title: "S" }, "series/s.yml"), { slug: "s", title: "S" });
  assert.throws(() => validateSeries({ slug: "s" }, "series/s.yml"), isValidation(/"title"/));
  assert.throws(() => validateSeries({ title: "S" }, "series/s.yml"), isValidation(/slug/));
  assert.throws(() => validateSeries({ slug: "s", title: "S", blurb: 1 }, "series/s.yml"), isValidation(/"blurb"/));
  assert.throws(() => validateSeries(null, "series/s.yml"), isValidation(/slug/));
});

test("every page, series and site field has a form label and description", () => {
  const schema = getSchema();
  for (const field of [...schema.page.frontmatter, ...schema.series.fields, ...schema.site.fields]) {
    assert.ok(field.label && field.description, `${field.name} has a label and description`);
  }
  const required = new Map(schema.site.fields.map((f) => [f.name, f.required]));
  assert.equal(required.get("hero.subheadline"), false);
  assert.equal(required.get("nav"), false);
  assert.equal(required.get("creator_bio"), false);
});

test("creator_bio is checked, and its old name bio is still accepted but not both", () => {
  const base = { site_title: "T", hero: { headline: "H" } };
  assert.equal(parseSiteYml(yaml.dump({ ...base, creator_bio: "Me" }), "site.yml").creator_bio, "Me");
  assert.equal(parseSiteYml(yaml.dump({ ...base, bio: "Me" }), "site.yml").bio, "Me");
  assert.throws(() => parseSiteYml(yaml.dump({ ...base, creator_bio: 3 }), "site.yml"), isValidation(/"creator_bio"/));
  assert.throws(() => parseSiteYml(yaml.dump({ ...base, creator_bio: "A", bio: "B" }), "site.yml"), isValidation(/renamed to "creator_bio"/));
});
