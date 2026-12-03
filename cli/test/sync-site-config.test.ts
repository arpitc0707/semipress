// cli/test/sync-site-config.test.ts
// Parsing and image-path validation for site.yml. No database needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import yaml from "js-yaml";
import { parseSiteYml, resolveSiteImages, getWatermark } from "../src/sync/sync-site.ts";
import { ValidationError } from "../src/errors.ts";

const base = {
  site_title: "T",
  hero: { headline: "H", subheadline: "S" },
  nav: [],
  bio: "b",
};

async function makeDir(extra: Record<string, unknown>, files: Record<string, string> = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-site-config-"));
  const siteFile = path.join(dir, "site.yml");
  await fs.writeFile(siteFile, yaml.dump({ ...base, ...extra }));
  for (const [name, content] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), content);
  }
  return { dir, siteFile };
}

test("accepts a site.yml with none of the new optional fields", () => {
  assert.doesNotThrow(() => parseSiteYml(yaml.dump(base), "site.yml"));
});

test("accepts all new optional fields", () => {
  const raw = yaml.dump({
    ...base,
    description: "d",
    author: "a",
    home_label: "Start",
    subscribe_url: "https://example.com/subscribe",
    empty_state: "Nothing yet",
    images: { logo: "assets/logo.png", icon: "assets/icon.png", favicon: "assets/fav.png", watermark: "assets/wm.png" },
  });
  const data = parseSiteYml(raw, "site.yml");
  assert.equal(data.author, "a");
  assert.equal(data.images?.logo, "assets/logo.png");
});

test("rejects non-string optional fields and unknown image keys", () => {
  assert.throws(() => parseSiteYml(yaml.dump({ ...base, author: 5 }), "site.yml"), ValidationError);
  assert.throws(() => parseSiteYml(yaml.dump({ ...base, images: { banner: "x.png" } }), "site.yml"), ValidationError);
  assert.throws(() => parseSiteYml(yaml.dump({ ...base, images: { logo: "" } }), "site.yml"), ValidationError);
  assert.throws(() => parseSiteYml(yaml.dump({ ...base, images: ["a.png"] }), "site.yml"), ValidationError);
});

test("resolveSiteImages returns file bytes for configured images", async () => {
  const { siteFile } = await makeDir({ images: { logo: "assets/logo.png" } }, { "assets/logo.png": "png-bytes" });
  const data = parseSiteYml(await fs.readFile(siteFile, "utf8"), siteFile);
  const images = await resolveSiteImages(data, siteFile);
  assert.equal(images.logo?.bytes.toString(), "png-bytes");
  assert.equal(images.icon, undefined);
});

test("resolveSiteImages rejects a missing file, a bad extension and a path outside the content folder", async () => {
  for (const [images, files] of [
    [{ logo: "assets/missing.png" }, {}],
    [{ logo: "assets/logo.gif" }, { "assets/logo.gif": "x" }],
    [{ watermark: "assets/mark.ico" }, { "assets/mark.ico": "x" }],
    [{ logo: "../outside.png" }, {}],
  ] as const) {
    const { siteFile } = await makeDir({ images }, files);
    const data = parseSiteYml(await fs.readFile(siteFile, "utf8"), siteFile);
    await assert.rejects(() => resolveSiteImages(data, siteFile), ValidationError, JSON.stringify(images));
  }
});

test("getWatermark returns the watermark file, or null when none is configured", async () => {
  const withMark = await makeDir({ images: { watermark: "assets/wm.png" } }, { "assets/wm.png": "wm" });
  const found = await getWatermark(withMark.siteFile);
  assert.equal(found?.bytes.toString(), "wm");
  assert.ok(found!.absPath.endsWith(path.join("assets", "wm.png")));

  const without = await makeDir({});
  assert.equal(await getWatermark(without.siteFile), null);
});
