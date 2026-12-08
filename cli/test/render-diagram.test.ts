// cli/test/render-diagram.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { renderDiagramToPng } from "../src/diagrams/render-diagram.ts";

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
// The watermark now comes from the author's site.yml; tests use a fixture copy.
const watermarkPath = path.join(fixturesDir, "watermark.png");

test("renders a fixed-size diagram cropped to its root div, not the viewport", async () => {
  const { png, width, height } = await renderDiagramToPng(path.join(fixturesDir, "fixed-size-diagram.html"), { watermarkPath });
  assert.equal(width, 400);
  assert.equal(height, 200);
  assert.ok(png.length > 0);
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a"); // PNG magic bytes
});

test("overlays the watermark in place when the corner is already clear", async () => {
  const { png, width, height } = await renderDiagramToPng(path.join(fixturesDir, "fixed-size-diagram.html"), { watermarkPath });
  // fixed-size-diagram.html's only content is a box in the top-left, so the
  // bottom-right corner is clear background — no need to grow the canvas.
  assert.equal(width, 400);
  assert.equal(height, 200);

  // That corner should be flat #eee (238,238,238) UNLESS something was
  // composited there.
  const cornerSize = 80;
  const { data, info } = await sharp(png)
    .extract({ left: width - cornerSize, top: height - cornerSize / 2, width: cornerSize, height: cornerSize / 2 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let allBackground = true;
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i] !== 238 || data[i + 1] !== 238 || data[i + 2] !== 238) {
      allBackground = false;
      break;
    }
  }
  assert.ok(!allBackground, "expected the watermark to change some pixels in the bottom-right corner");
});

test("appends a watermark band instead of covering content that reaches the corner", async () => {
  const { width, height } = await renderDiagramToPng(path.join(fixturesDir, "edge-content-diagram.html"), { watermarkPath });
  // edge-content-diagram.html has a red box flush against the bottom-right
  // corner, so the in-place overlay must be rejected and the canvas grown.
  assert.equal(width, 300);
  assert.ok(height > 150, `expected a watermark band to grow the canvas, got height=${height}`);
});

test("adds no watermark and does not grow the canvas when no watermark is configured", async () => {
  const withMark = await renderDiagramToPng(path.join(fixturesDir, "edge-content-diagram.html"), { watermarkPath });
  const without = await renderDiagramToPng(path.join(fixturesDir, "edge-content-diagram.html"));
  assert.equal(without.width, 300);
  assert.equal(without.height, 150);
  assert.ok(without.height < withMark.height);
});

test("renders a mermaid diagram cropped to its svg, not the fluid container", async () => {
  const { png, width, height } = await renderDiagramToPng(path.join(fixturesDir, "mermaid-diagram.html"));
  assert.ok(width > 0 && width < 1400, `expected a tight crop, got width=${width}`);
  assert.ok(height > 0);
  assert.ok(png.length > 0);
});

test("renders a canvas wider than the default viewport in full", async () => {
  const { png, width, height } = await renderDiagramToPng(path.join(fixturesDir, "wide-diagram.html"), { watermarkPath });
  const meta = await sharp(png).metadata();
  assert.equal(width, 1760);
  assert.equal(meta.width, 1760, "the PNG itself must be as wide as the canvas, not cut at the viewport");
  assert.equal(meta.height, height);
  // The red box in the top-right corner must be in the image.
  const { data } = await sharp(png).extract({ left: 1700, top: 10, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([data[0], data[1], data[2]], [204, 0, 0]);
});
