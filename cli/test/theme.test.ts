// cli/test/theme.test.ts
// The site.yml theme: validation, font files, and the CSS it produces. No
// database needed. The font fixtures are OFL-licensed (see fixtures/fonts).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import { contrastRatio, DEFAULT_COLORS, readFontFile, resolveThemeFonts, themeCss, themeValues, validateTheme } from "../src/theme.ts";
import { DEFAULT_MAIL_THEME } from "../../packages/mail/src/index.ts";
import { parseSiteYml } from "../src/sync/sync-site.ts";
import { ValidationError } from "../src/errors.ts";

const FONTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "fonts");
const VARIABLE = path.join(FONTS, "inter-variable.woff2");
const BOLD_ITALIC = path.join(FONTS, "source-serif-bold-italic.woff2");

const base = { site_title: "T", hero: { headline: "H", subheadline: "S" }, nav: [], bio: "b" };

async function contentDir(): Promise<{ dir: string; siteFile: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-theme-"));
  await fs.mkdir(path.join(dir, "assets", "fonts"), { recursive: true });
  await fs.copyFile(VARIABLE, path.join(dir, "assets", "fonts", "inter.woff2"));
  await fs.copyFile(BOLD_ITALIC, path.join(dir, "assets", "fonts", "serif-bold-italic.woff2"));
  return { dir, siteFile: path.join(dir, "site.yml") };
}

test("site.yml without a theme is still valid", () => {
  assert.equal(parseSiteYml(yaml.dump(base), "site.yml").theme, undefined);
});

test("a full theme validates and colours are lower-cased", () => {
  const data = parseSiteYml(
    yaml.dump({
      ...base,
      theme: {
        fonts: { heading: { name: "Fraunces", files: ["assets/a.woff2"] }, body: { name: "Inter", files: ["assets/b.woff2"] } },
        colors: { text: "#1A1A1A", background: "#fff", accent: "#2f6e57", muted: "#6b6b6b" },
      },
    }),
    "site.yml",
  );
  assert.equal(data.theme?.colors?.text, "#1a1a1a");
  assert.deepEqual(data.theme?.fonts?.heading, { name: "Fraunces", files: ["assets/a.woff2"] });
});

test("invalid theme values fail with the field named", () => {
  const cases: [unknown, RegExp][] = [
    ["dark", /"theme"/],
    [{ colours: {} }, /"theme\.colours"/],
    [{ colors: { accent: "green" } }, /"theme\.colors\.accent"/],
    [{ colors: { link: "#000" } }, /"theme\.colors\.link"/],
    [{ fonts: { code: { name: "Mono", files: ["a.woff2"] } } }, /"theme\.fonts\.code"/],
    [{ fonts: { body: { name: 'Evil"}body{', files: ["a.woff2"] } } }, /"theme\.fonts\.body\.name"/],
    [{ fonts: { body: { name: "Inter", files: [] } } }, /"theme\.fonts\.body\.files"/],
    [{ fonts: { body: { name: "Inter" } } }, /"theme\.fonts\.body\.files"/],
  ];
  for (const [theme, message] of cases) {
    assert.throws(() => validateTheme(theme, "site.yml"), (err: Error) => err instanceof ValidationError && message.test(err.message));
  }
});

test("reads weight and style from font files", async () => {
  assert.deepEqual(readFontFile(await fs.readFile(VARIABLE)), { weight: [100, 900], style: "normal" });
  assert.deepEqual(readFontFile(await fs.readFile(BOLD_ITALIC)), { weight: 700, style: "italic" });
  assert.throws(() => readFontFile(Buffer.from("not a font")));
});

test("resolves font files inside the content folder", async () => {
  const { siteFile } = await contentDir();
  const files = await resolveThemeFonts(
    { fonts: { heading: { name: "Serif", files: ["assets/fonts/serif-bold-italic.woff2"] }, body: { name: "Inter", files: ["assets/fonts/inter.woff2"] } } },
    siteFile,
  );
  assert.deepEqual(
    files.map((f) => [f.role, f.rel, f.ext, f.face]),
    [
      ["heading", "assets/fonts/serif-bold-italic.woff2", ".woff2", { weight: 700, style: "italic" }],
      ["body", "assets/fonts/inter.woff2", ".woff2", { weight: [100, 900], style: "normal" }],
    ],
  );
});

test("rejects font files that are missing, outside, the wrong type or unreadable", async () => {
  const { dir, siteFile } = await contentDir();
  await fs.writeFile(path.join(dir, "assets", "fonts", "fake.woff2"), "nope");
  const cases: [string, RegExp][] = [
    ["assets/fonts/missing.woff2", /was not found/],
    ["../outside.woff2", /inside the content folder/],
    ["assets/fonts/inter.eot", /must be one of/],
    ["assets/fonts/fake.woff2", /not a readable font file/],
  ];
  for (const [file, message] of cases) {
    await assert.rejects(
      resolveThemeFonts({ fonts: { body: { name: "Inter", files: [file] } } }, siteFile),
      (err: Error) => err instanceof ValidationError && /"theme\.fonts\.body\.files"/.test(err.message) && message.test(err.message),
    );
  }
});

test("an empty theme produces no CSS", () => {
  assert.equal(themeCss({}, [], () => ""), "");
});

test("colours become the site's variables and the post-body palette", () => {
  const css = themeCss({ colors: { text: "#111111", accent: "#aa0000" } }, [], () => "");
  assert.match(css, /:root\{--color-ink:#111111;--color-accent:#aa0000\}/);
  assert.match(css, /\.prose\{[^}]*--tw-prose-body:var\(--color-ink\)/);
  assert.doesNotMatch(css, /--color-paper|--tw-prose-captions/);
});

test("fonts get a stack with fallbacks and one @font-face per file", async () => {
  const { siteFile } = await contentDir();
  const theme = { fonts: { heading: { name: "Serif", files: ["assets/fonts/serif-bold-italic.woff2"] }, body: { name: "Inter", files: ["assets/fonts/inter.woff2"] } } };
  const files = await resolveThemeFonts(theme, siteFile);
  const css = themeCss(theme, files, (f) => `https://cdn.example/${path.basename(f.rel)}`);
  assert.match(css, /--font-serif:"Serif", var\(--font-source-serif\), Georgia, serif/);
  assert.match(css, /--font-sans:"Inter", var\(--font-inter\), system-ui, sans-serif/);
  assert.match(
    css,
    /@font-face\{font-family:"Serif";src:url\("https:\/\/cdn\.example\/serif-bold-italic\.woff2"\) format\("woff2"\);font-weight:700;font-style:italic;font-display:swap\}/,
  );
  assert.match(css, /font-family:"Inter";[^}]*font-weight:100 900;font-style:normal/);
});

test("contrast ratio matches WCAG", () => {
  assert.equal(Math.round(contrastRatio("#000", "#ffffff")), 21);
  assert.equal(contrastRatio("#777777", "#777777"), 1);
  assert.ok(contrastRatio("#1a1a1a", "#fdfcfa") > 4.5);
});

// web/app/globals.css can't read DEFAULT_COLORS at build time (Tailwind's
// @theme needs literal values), so its fallback colours are a second,
// hand-kept copy. This catches the two drifting apart.
test("globals.css's built-in colours match the theme's defaults", async () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const css = await fs.readFile(path.join(repoRoot, "web", "app", "globals.css"), "utf8");
  const read = (varName: string) => css.match(new RegExp(`--${varName}:\\s*(#[0-9a-fA-F]{3,6})`))?.[1];
  assert.equal(read("color-ink"), DEFAULT_COLORS.text);
  assert.equal(read("color-paper"), DEFAULT_COLORS.background);
  assert.equal(read("color-accent"), DEFAULT_COLORS.accent);
  assert.equal(read("color-muted"), DEFAULT_COLORS.muted);
});

test("themeValues fills defaults", () => {
  assert.deepEqual(themeValues(undefined), {
    fonts: { heading: "Source Serif 4", body: "Inter" },
    colors: { text: "#1a1a1a", background: "#fdfcfa", accent: "#00576c", muted: "#6b6b6b" },
  });
  assert.equal(themeValues({ fonts: { body: { name: "Lora", files: [] } } }).fonts.body, "Lora");
});

test("themeValues' defaults match the mail package's DEFAULT_MAIL_THEME", () => {
  assert.deepEqual(themeValues(undefined), DEFAULT_MAIL_THEME);
});
