import { test } from "node:test";
import assert from "node:assert/strict";
import { getPath, imageChoices, normalizeSite, setPath, siteChanges } from "../lib/site-form.ts";

const DATA = { site_title: "T", hero: { headline: "H", subheadline: "S" }, nav: [{ label: "About", href: "/about" }], bio: "Hi" };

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
  const after = setPath(setPath(DATA, "hero.subheadline", ""), "bio", "");
  assert.deepEqual(siteChanges({ data: DATA, theme: {} }, { data: after, theme: {} }), { hero: { headline: "H" }, bio: null });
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
});
