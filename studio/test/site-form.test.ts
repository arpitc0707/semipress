import { test } from "node:test";
import assert from "node:assert/strict";
import { fromFile, getPath, imageChoices, normalizeSite, setPath, SITE_SECTIONS, siteChanges } from "../lib/site-form.ts";

const DATA = { site_title: "T", hero: { headline: "H", subheadline: "S" }, nav: [{ label: "About", href: "/about" }], creator_bio: "Hi" };

test("reads and sets dotted paths without mutating", () => {
  assert.equal(getPath(DATA, "hero.headline"), "H");
  const next = setPath(DATA, "images.logo", "assets/logo.png");
  assert.deepEqual(next.images, { logo: "assets/logo.png" });
  assert.equal("images" in DATA, false);
});

test("no edits means no changes", () => {
  assert.deepEqual(siteChanges({ data: DATA, theme: {} }, { data: structuredClone(DATA), theme: {} }), {});
});

test("changes are per top-level key; blanks and empty sections are removed", () => {
  const after = setPath(setPath(DATA, "hero.subheadline", ""), "creator_bio", "");
  assert.deepEqual(siteChanges({ data: DATA, theme: {} }, { data: after, theme: {} }), { hero: { headline: "H" }, creator_bio: null });
  const blankLinks = { ...DATA, nav: [{ label: "", href: "" }] };
  assert.deepEqual(siteChanges({ data: DATA, theme: {} }, { data: blankLinks, theme: {} }), { nav: null });
  assert.deepEqual(normalizeSite({ ...DATA, images: { logo: "" } }, {}), DATA);
  assert.deepEqual(siteChanges({ data: DATA, theme: {} }, { data: DATA, theme: { colors: { accent: "#000" } } }), {
    theme: { colors: { accent: "#000" } },
  });
});

test("the watermark can't be an .ico", () => {
  assert.deepEqual(imageChoices("images.watermark", ["a.png", "b.ico"]), ["a.png"]);
  assert.deepEqual(imageChoices("images.favicon", ["a.png", "b.ico"]), ["a.png", "b.ico"]);
  assert.deepEqual(imageChoices("images.social", ["a.png", "b.JPG", "c.jpeg", "d.svg", "e.webp", "f.ico"]), ["a.png", "b.JPG", "c.jpeg"]);
});

test("a file that still says `bio` shows it as the creator bio and renames it when edited", () => {
  const { creator_bio, ...rest } = DATA;
  const legacy = { ...rest, bio: creator_bio };
  assert.deepEqual(fromFile(legacy), { ...rest, creator_bio: "Hi" });
  assert.deepEqual(siteChanges({ data: legacy, theme: {} }, { data: fromFile(legacy), theme: {} }), {});
  assert.deepEqual(siteChanges({ data: legacy, theme: {} }, { data: { ...fromFile(legacy), creator_bio: "Me" }, theme: {} }), {
    creator_bio: "Me",
    bio: null,
  });
});

test("Email has its own section after Newsletter", () => {
  const titles = SITE_SECTIONS.map((s) => s.title);
  assert.equal(titles[titles.indexOf("Newsletter") + 1], "Email");
  assert.deepEqual(SITE_SECTIONS.find((s) => s.title === "Email")!.fields, ["email.from", "email.reply_to"]);
});

test("a saved site with only email.from leaves email.reply_to out", () => {
  const onlyFrom = setPath(DATA, "email.from", "Pub <hello@example.com>");
  assert.deepEqual(normalizeSite(setPath(onlyFrom, "email.reply_to", ""), {}).email, { from: "Pub <hello@example.com>" });
  assert.deepEqual(normalizeSite(setPath(DATA, "email.from", ""), {}).email, undefined);
});
