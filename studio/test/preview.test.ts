import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { renderPreview } from "../lib/preview.ts";
import { renderDiagramPreview, resolveDiagramPath } from "../lib/diagrams.ts";
import { StudioError } from "../lib/errors.ts";

test("renders prompt blocks and points diagrams at the preview route", async () => {
  const html = await renderPreview(
    ':::prompt{title="Ask"}\nDo it.\n:::\n\n::diagram{src="diagrams/demo/box.svg" alt="Box" caption="A box"}\n',
  );
  assert.match(html, /prompt-block/);
  assert.match(html, /src="\/api\/diagram\?src=diagrams%2Fdemo%2Fbox\.svg"/);
  assert.match(html, /A box/);
});

test("rejects diagram paths outside diagrams/<topic>/<file>", () => {
  for (const bad of ["../site.yml", "diagrams/a/../../x", "posts/a/post.md", "diagrams/x.svg"]) {
    assert.throws(() => resolveDiagramPath("/c", bad), StudioError);
  }
});

test("renders each diagram once and serves repeats from the cache", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-diagram-"));
  await fs.mkdir(path.join(dir, "diagrams", "demo"), { recursive: true });
  await fs.writeFile(path.join(dir, "diagrams", "demo", "box.svg"), "<svg/>");
  let calls = 0;
  const fakeRender = async () => {
    calls++;
    return { png: Buffer.from("png"), width: 1, height: 1 };
  };
  const first = await renderDiagramPreview(dir, "diagrams/demo/box.svg", fakeRender);
  const second = await renderDiagramPreview(dir, "diagrams/demo/box.svg", fakeRender);
  assert.equal(first.toString(), "png");
  assert.equal(second.toString(), "png");
  assert.equal(calls, 1);
  await assert.rejects(renderDiagramPreview(dir, "diagrams/demo/missing.svg", fakeRender), (e: StudioError) => e.status === 404);
});

test("a diagram's preview address changes when its file changes", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-preview-"));
  const file = path.join(dir, "diagrams", "demo", "box.svg");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, "<svg/>");
  const body = '::diagram{src="diagrams/demo/box.svg" alt="Box" caption="A box"}\n';
  const before = await renderPreview(body, dir);
  assert.match(before, /src="\/api\/diagram\?src=diagrams%2Fdemo%2Fbox\.svg&(amp;)?v=\d+"/);
  await fs.utimes(file, new Date(), new Date(Date.now() + 60_000));
  assert.notEqual(await renderPreview(body, dir), before);
});
