import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addSiteLink, listFontFiles, listImageFiles, previewTheme, readAsset, readSite, saveSite } from "../lib/site-file.ts";
import type { Theme } from "@semipress/cli/lib";
import { fromForm, missingBold, toForm, toHex6 } from "../lib/theme-form.ts";
import { StudioError } from "../lib/errors.ts";

const FONTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "cli", "test", "fixtures", "fonts");

// Hand-formatted site.yml: comments, quoting and order must survive a theme save.
const SITE = [
  "# Site settings",
  'site_title: "My site"   # short name',
  "hero:",
  "  headline: Hello",
  "  subheadline: World",
  "nav:",
  "  - label: About",
  "    href: /about",
  "bio: |",
  "  I write things.",
  "",
].join("\n");

const saveSiteTheme = (dir: string, input: { baseRaw: string; theme: Theme; force?: boolean }) =>
  saveSite(dir, { baseRaw: input.baseRaw, changes: { theme: input.theme }, force: input.force });

async function contentDir(site = SITE): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-site-"));
  await fs.writeFile(path.join(dir, "site.yml"), site);
  await fs.mkdir(path.join(dir, "assets", "fonts"), { recursive: true });
  await fs.copyFile(path.join(FONTS, "inter-variable.woff2"), path.join(dir, "assets", "fonts", "inter.woff2"));
  await fs.writeFile(path.join(dir, "assets", "fonts", "broken.woff2"), "nope");
  await fs.writeFile(path.join(dir, "assets", "logo.png"), "png");
  return dir;
}

test("adding a theme appends a theme block and leaves every other line alone", async () => {
  const dir = await contentDir();
  await saveSiteTheme(dir, { baseRaw: SITE, theme: { colors: { accent: "#AA0000" }, fonts: { body: { name: "Inter", files: ["assets/fonts/inter.woff2"] } } } });
  const saved = await fs.readFile(path.join(dir, "site.yml"), "utf8");
  assert.ok(saved.startsWith(SITE), "the original lines are untouched");
  assert.equal(
    saved.slice(SITE.length),
    "theme:\n  colors:\n    accent: \"#aa0000\"\n  fonts:\n    body:\n      name: Inter\n      files:\n        - assets/fonts/inter.woff2\n",
  );
  assert.deepEqual((await readSite(dir)).theme, { colors: { accent: "#aa0000" }, fonts: { body: { name: "Inter", files: ["assets/fonts/inter.woff2"] } } });
});

test("changing or clearing the theme rewrites only the theme block", async () => {
  const withTheme = SITE.replace("nav:", 'theme:\n  colors:\n    accent: "#2f6e57"\nnav:');
  const dir = await contentDir(withTheme);
  await saveSiteTheme(dir, { baseRaw: withTheme, theme: { colors: { accent: "#123456" } } });
  assert.equal(await fs.readFile(path.join(dir, "site.yml"), "utf8"), withTheme.replace("#2f6e57", "#123456"));
  const current = await fs.readFile(path.join(dir, "site.yml"), "utf8");
  await saveSiteTheme(dir, { baseRaw: current, theme: { colors: { accent: "" } } });
  assert.equal(await fs.readFile(path.join(dir, "site.yml"), "utf8"), SITE);
});

test("refuses an invalid theme and a file changed on disk", async () => {
  const dir = await contentDir();
  await assert.rejects(saveSiteTheme(dir, { baseRaw: SITE, theme: { colors: { accent: "green" } } }), (e: StudioError) => e.status === 422);
  await assert.rejects(
    saveSiteTheme(dir, { baseRaw: SITE, theme: { fonts: { body: { name: "X", files: ["assets/fonts/broken.woff2"] } } } }),
    (e: StudioError) => e.status === 422 && /not a readable font/.test(e.message),
  );
  await fs.appendFile(path.join(dir, "site.yml"), "description: edited elsewhere\n");
  await assert.rejects(saveSiteTheme(dir, { baseRaw: SITE, theme: { colors: { accent: "#000" } } }), (e: StudioError) => e.status === 409);
  await saveSiteTheme(dir, { baseRaw: SITE, theme: { colors: { accent: "#000" } }, force: true });
  const saved = await fs.readFile(path.join(dir, "site.yml"), "utf8");
  assert.match(saved, /edited elsewhere/);
  assert.match(saved, /accent: "#000"/);
});

test("the preview CSS points fonts at the Studio's asset route and reports contrast", async () => {
  const dir = await contentDir();
  const r = await previewTheme(dir, { colors: { text: "#999999", background: "#aaaaaa" }, fonts: { body: { name: "Inter", files: ["assets/fonts/inter.woff2"] } } });
  assert.match(r.css, /url\("\/api\/asset\?path=assets%2Ffonts%2Finter\.woff2"\)/);
  assert.ok(r.contrast < 1.5);
  assert.deepEqual(await previewTheme(dir, {}), { css: "", contrast: 16.97 });
});

test("lists font files in assets with their weight and style", async () => {
  const dir = await contentDir();
  assert.deepEqual(await listFontFiles(dir), [
    { path: "assets/fonts/broken.woff2", face: null },
    { path: "assets/fonts/inter.woff2", face: { weight: [100, 900], style: "normal" } },
  ]);
});

test("serves only fonts and images from inside assets", async () => {
  const dir = await contentDir();
  assert.equal((await readAsset(dir, "assets/fonts/inter.woff2")).type, "font/woff2");
  assert.equal((await readAsset(dir, "assets/logo.png")).type, "image/png");
  for (const bad of ["site.yml", "assets/notes.txt", "assets/../site.yml", "../x.woff2", ""]) {
    await assert.rejects(readAsset(dir, bad), (e: StudioError) => e.status === 400, bad);
  }
  await assert.rejects(readAsset(dir, "assets/fonts/missing.woff2"), (e: StudioError) => e.status === 404);
});

test("the form keeps only what is set", () => {
  const form = toForm({});
  assert.deepEqual(fromForm(form), {});
  form.colors.accent = " #ABCDEF ";
  form.fonts.heading = { name: "Fraunces ", files: ["a.woff2"] };
  assert.deepEqual(fromForm(form), { colors: { accent: "#abcdef" }, fonts: { heading: { name: "Fraunces", files: ["a.woff2"] } } });
  assert.equal(toHex6("#abc"), "#aabbcc");
  assert.equal(toHex6("nope"), null);
  assert.equal(missingBold([{ weight: 400, style: "normal" }, { weight: 700, style: "italic" }]), true);
  assert.equal(missingBold([{ weight: [100, 900], style: "normal" }]), false);
  assert.equal(missingBold([]), false);
});

test("saving a top-level field rewrites only its lines; nested fields rewrite their block", async () => {
  const dir = await contentDir();
  await saveSite(dir, { baseRaw: SITE, changes: { subscribe_url: "https://example.substack.com/subscribe" } });
  let saved = await fs.readFile(path.join(dir, "site.yml"), "utf8");
  assert.equal(saved, SITE + "subscribe_url: https://example.substack.com/subscribe\n");
  await saveSite(dir, { baseRaw: saved, changes: { hero: { headline: "Hi", subheadline: "World" } } });
  saved = await fs.readFile(path.join(dir, "site.yml"), "utf8");
  assert.equal(saved, SITE.replace("headline: Hello", "headline: Hi") + "subscribe_url: https://example.substack.com/subscribe\n");
  await saveSite(dir, { baseRaw: saved, changes: { nav: [{ label: "Now", href: "/now" }, { label: "About", href: "/about" }] } });
  saved = await fs.readFile(path.join(dir, "site.yml"), "utf8");
  assert.match(saved, /nav:\n  - label: Now\n    href: \/now\n  - label: About\n    href: \/about\nbio: \|/);
  assert.match(saved, /^# Site settings\nsite_title: "My site"   # short name\n/);
});

test("refuses a site.yml that publishing would reject", async () => {
  const dir = await contentDir();
  const rejects = async (changes: Record<string, unknown>, pattern: RegExp) =>
    assert.rejects(saveSite(dir, { baseRaw: SITE, changes }), (e: StudioError) => e.status === 422 && pattern.test(e.message));
  await rejects({ site_title: null }, /"site_title"/);
  await rejects({ nav: [{ label: "No address" }] }, /"nav"/);
  await rejects({ images: { logo: "assets/missing.png" } }, /images\.logo/);
  assert.equal(await fs.readFile(path.join(dir, "site.yml"), "utf8"), SITE);
  // Optional fields can be removed.
  await saveSite(dir, { baseRaw: SITE, changes: { nav: null, bio: null } });
  assert.equal(await fs.readFile(path.join(dir, "site.yml"), "utf8"), SITE.replace(/nav:[\s\S]*$/, ""));
});

test("adds a link to the nav or the footer, creating the footer if needed", async () => {
  const dir = await contentDir();
  await addSiteLink(dir, "footer", { label: "Terms", href: "/terms" });
  let saved = await fs.readFile(path.join(dir, "site.yml"), "utf8");
  assert.equal(saved, SITE + "footer:\n  links:\n    - label: Terms\n      href: /terms\n");
  await addSiteLink(dir, "nav", { label: "Now", href: "/now" });
  saved = await fs.readFile(path.join(dir, "site.yml"), "utf8");
  assert.match(saved, /nav:\n  - label: About\n    href: \/about\n  - label: Now\n    href: \/now\n/);
});

test("lists image files in assets", async () => {
  assert.deepEqual(await listImageFiles(await contentDir()), ["assets/logo.png"]);
});
