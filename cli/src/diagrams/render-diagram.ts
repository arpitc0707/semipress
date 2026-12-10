import { chromium } from "playwright";
import sharp from "sharp";
import path from "node:path";
import fs from "node:fs/promises";

const PAD = 16;

// Mermaid keeps entity text/box size constant in absolute pixels regardless
// of table count, and the crop below hugs that content tightly — so a
// one-table ERD exports far narrower than a many-table one. The site (and
// the newsletter) only ever shrinks an image down to fit its column, never
// stretches a narrow one up, so a tight single-table crop displays at full
// native size while a wide multi-table one gets shrunk — making the small
// one look comparatively oversized. Padding narrow crops out to this floor
// (with the diagram's own background colour, not synthesized) fixes the
// apparent size without touching mermaid's font size or any site-side CSS,
// so it's correct everywhere the PNG is used.
const MIN_ERD_WIDTH = 900;

// Mermaid also keeps each row's height constant in absolute pixels regardless
// of how few rows a table has, so a sparse one-table ERD can still render
// tall — padding width (above) doesn't touch that. Scaling the whole render
// down for low-row-count diagrams shrinks both dimensions together, so a
// diagram's on-page footprint actually reflects how much it shows. Below
// this row count the diagram shrinks (by width and height alike); at or
// above it, renders at full size as before.
const ERD_SCALE_BASELINE_ROWS = 20;
const ERD_SCALE_MIN = 0.55;

// The site displays every diagram scaled to the same column width, so the
// watermark must stay proportional to each diagram's own native canvas size
// to look consistent once scaled — not clamped to one flat pixel width,
// which made it shrink on-screen for any diagram wider than ~1150px (this
// repo's Design-canvas diagrams range roughly 1200-1760px wide).
const WATERMARK_WIDTH_RATIO = 0.2;
const WATERMARK_WIDTH_MIN = 120;
const WATERMARK_WIDTH_MAX = 400;
const WATERMARK_MARGIN_RATIO = 0.008;
const WATERMARK_MARGIN_MIN = 4;
const WATERMARK_MARGIN_MAX = 12;

// How close a pixel must be to the sampled background, per channel, to count
// as "background" rather than real content.
const BACKGROUND_TOLERANCE = 12;
// How much of the target corner must read as background for an in-place
// overlay to be considered safe.
const BACKGROUND_MATCH_THRESHOLD = 0.97;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

const trimmedWatermarks = new Map<string, Promise<{ buffer: Buffer; width: number; height: number }>>();

// Loaded and trimmed once per file per process, not once per diagram — every
// call for the same path resolves to the same cached buffer.
function loadTrimmedWatermark(watermarkPath: string) {
  let cached = trimmedWatermarks.get(watermarkPath);
  if (!cached) {
    cached = (async () => {
      const buffer = await sharp(watermarkPath).trim().toBuffer();
      const { width, height } = await sharp(buffer).metadata();
      return { buffer, width: width ?? 1, height: height ?? 1 };
    })();
    trimmedWatermarks.set(watermarkPath, cached);
  }
  return cached;
}

async function averageCornerColor(png: Buffer, width: number, height: number) {
  const swatchWidth = Math.min(8, width);
  const swatchHeight = Math.min(8, height);
  const { data, info } = await sharp(png)
    .extract({ left: 0, top: 0, width: swatchWidth, height: swatchHeight })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let r = 0, g = 0, b = 0;
  const pixels = data.length / info.channels;
  for (let i = 0; i < data.length; i += info.channels) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  return { r: Math.round(r / pixels), g: Math.round(g / pixels), b: Math.round(b / pixels) };
}

// Whether the rectangle the logo would land on is free of real content —
// i.e. close enough to the diagram's own background color everywhere — so an
// in-place overlay is safe without covering anything.
async function regionIsClear(
  png: Buffer,
  region: { left: number; top: number; width: number; height: number },
  background: { r: number; g: number; b: number },
) {
  if (region.width <= 0 || region.height <= 0) return false;

  const { data, info } = await sharp(png).extract(region).raw().toBuffer({ resolveWithObject: true });
  let matching = 0;
  const pixels = data.length / info.channels;
  for (let i = 0; i < data.length; i += info.channels) {
    if (
      Math.abs(data[i] - background.r) <= BACKGROUND_TOLERANCE &&
      Math.abs(data[i + 1] - background.g) <= BACKGROUND_TOLERANCE &&
      Math.abs(data[i + 2] - background.b) <= BACKGROUND_TOLERANCE
    ) {
      matching++;
    }
  }
  return matching / pixels >= BACKGROUND_MATCH_THRESHOLD;
}

function rectsOverlap(
  a: { left: number; top: number; width: number; height: number },
  b: { left: number; top: number; width: number; height: number },
) {
  return a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;
}

// Stamped onto every diagram here when site.yml provides a watermark, rather
// than relying on each source file to include it, so the mark is consistent regardless of
// source shape (mermaid ERD, raw SVG, Design-canvas export) or whether the
// author remembered it.
//
// Diagrams already designed with clearance in their bottom-right corner
// (fixed-canvas cards that follow diagram-style.yml's eventual 64px padding)
// get the logo overlaid in place, at their original size. Diagrams cropped
// tight enough that real content already reaches that corner (pre-style-
// guide mermaid ERDs) instead get a thin band appended below, so the logo
// never covers content — at the cost of a slightly taller image only for
// those.
async function applyWatermark(
  png: Buffer,
  diagramWidth: number,
  diagramHeight: number,
  watermarkPath: string,
  contentRect?: { left: number; top: number; width: number; height: number },
) {
  const margin = clamp(Math.round(diagramWidth * WATERMARK_MARGIN_RATIO), WATERMARK_MARGIN_MIN, WATERMARK_MARGIN_MAX);

  // The source file has its own (asymmetric) transparent padding baked in —
  // trim it so the margin we compute below is measured against the logo's
  // actual visible content, not its arbitrary canvas, and ends up the same
  // on the right as on the bottom.
  const trimmedWatermark = await loadTrimmedWatermark(watermarkPath);

  // Never let the logo exceed the diagram's own canvas, regardless of the
  // configured min/max — sharp refuses to composite an image larger than
  // its target, and very small/narrow diagrams can otherwise be smaller
  // than WATERMARK_WIDTH_MIN itself.
  const aspectRatio = trimmedWatermark.width / trimmedWatermark.height;
  const fitWidth = Math.max(1, diagramWidth - margin * 2);
  const fitHeight = Math.max(1, diagramHeight - margin * 2);

  let logoWidth = clamp(Math.round(diagramWidth * WATERMARK_WIDTH_RATIO), WATERMARK_WIDTH_MIN, WATERMARK_WIDTH_MAX);
  logoWidth = Math.min(logoWidth, fitWidth, Math.round(fitHeight * aspectRatio));

  const logo = await sharp(trimmedWatermark.buffer).resize({ width: logoWidth }).toBuffer();
  const logoHeight = (await sharp(logo).metadata()).height ?? 0;

  const background = await averageCornerColor(png, diagramWidth, diagramHeight);
  const logoLeft = Math.max(0, diagramWidth - margin - logoWidth);
  const logoTop = Math.max(0, diagramHeight - margin - logoHeight);

  const targetRegion = {
    left: logoLeft,
    top: logoTop,
    width: Math.min(logoWidth, diagramWidth - logoLeft),
    height: Math.min(logoHeight, diagramHeight - logoTop),
  };

  // For a mermaid crop we know the real content's exact rectangle, so test
  // for overlap directly rather than guessing from pixel colour — sampling
  // alone can misjudge a table row whose fill happens to read close enough
  // to the page background near its own border. No known rect (Design-canvas
  // crops, which rely on clearance drawn into the artwork itself) falls back
  // to the colour sample as before.
  const isClear = contentRect
    ? !rectsOverlap(targetRegion, contentRect)
    : await regionIsClear(png, targetRegion, background);

  if (isClear) {
    const composed = await sharp(png)
      .composite([{ input: logo, left: logoLeft, top: logoTop }])
      .png()
      .toBuffer();
    return { png: composed, width: diagramWidth, height: diagramHeight };
  }

  const bandHeight = logoHeight + margin * 2;
  const newHeight = diagramHeight + bandHeight;
  const bandedLogoTop = diagramHeight + margin;

  const composed = await sharp({
    create: { width: diagramWidth, height: newHeight, channels: 4, background: { ...background, alpha: 1 } },
  })
    .composite([
      { input: png, left: 0, top: 0 },
      { input: logo, left: logoLeft, top: bandedLogoTop },
    ])
    .png()
    .toBuffer();

  return { png: composed, width: diagramWidth, height: newHeight };
}

async function renderSvgFile(filePath: string) {
  const svgBuffer = await fs.readFile(filePath);
  const image = sharp(svgBuffer);
  const metadata = await image.metadata();
  const png = await image.png().toBuffer();
  return { png, width: metadata.width ?? 0, height: metadata.height ?? 0 };
}

async function renderHtmlFile(filePath: string) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 3000 } });
    await page.goto("file://" + path.resolve(filePath));
    // A screenshot can't capture beyond the viewport, so grow it to fit
    // canvases wider or taller than the default (diagram-style.yml's canvas
    // is 1600 px wide). Only ever grown, so mermaid pages that size
    // themselves to the viewport render as before.
    const size = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    }));
    if (size.width > 1400 || size.height > 3000) {
      await page.setViewportSize({ width: Math.max(1400, size.width), height: Math.max(3000, size.height) });
    }

    const mermaidSvg = page.locator("#erd svg");
    // Decide by the mermaid host, not the svg: mermaid renders asynchronously,
    // so the svg usually isn't in the DOM yet at this point.
    const hasMermaid = (await page.locator("#erd").count()) > 0;

    let clip: { x: number; y: number; width: number; height: number };
    let contentRect: { left: number; top: number; width: number; height: number } | undefined;
    if (hasMermaid) {
      await mermaidSvg.waitFor({ timeout: 15000 });
      await page.waitForTimeout(300);
      let box = await mermaidSvg.boundingBox();
      if (!box) throw new Error(`could not measure mermaid svg in ${filePath}`);

      const rowCount = await page
        .locator("#erd svg.erDiagram .row-rect-odd, #erd svg.erDiagram .row-rect-even")
        .count();
      if (rowCount > 0) {
        const scale = clamp(Math.sqrt(rowCount / ERD_SCALE_BASELINE_ROWS), ERD_SCALE_MIN, 1);
        if (scale < 1) {
          await page.addStyleTag({
            content: `#erd svg.erDiagram { transform: scale(${scale}); transform-origin: top center; }`,
          });
          box = await mermaidSvg.boundingBox();
          if (!box) throw new Error(`could not re-measure mermaid svg in ${filePath}`);
        }
      }

      let width = Math.ceil(box.width) + PAD * 2;
      if (width < MIN_ERD_WIDTH) {
        // These source files don't center #erd themselves — the svg just
        // sits at the body's left edge — so widening the crop in place would
        // pile all the extra canvas onto whichever side has room instead of
        // spreading it evenly. Center the content first, render-time only.
        await page.addStyleTag({ content: "#erd { display: flex; justify-content: center; }" });
        box = await mermaidSvg.boundingBox();
        if (!box) throw new Error(`could not re-measure mermaid svg in ${filePath}`);
      }

      let x = Math.max(0, box.x - PAD);
      if (width < MIN_ERD_WIDTH) {
        const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        const extra = MIN_ERD_WIDTH - width;
        x = Math.max(0, x - extra / 2);
        width = Math.min(MIN_ERD_WIDTH, pageWidth - x);
      }

      const y = Math.max(0, box.y - PAD);
      clip = {
        x,
        y,
        width,
        height: Math.ceil(box.height) + PAD * 2,
      };
      // Exact bounds of the real content within the crop, in the final
      // image's own coordinates — lets the watermark step test for overlap
      // directly instead of guessing from pixel colour, which can misjudge
      // a table row whose fill happens to be close to the page background.
      contentRect = { left: box.x - x, top: box.y - y, width: box.width, height: box.height };
    } else {
      const box = await page.locator("body > div").first().boundingBox();
      if (!box) throw new Error(`could not find a root div to crop to in ${filePath}`);
      clip = { x: box.x, y: box.y, width: box.width, height: box.height };
    }

    const png = await page.screenshot({ clip });
    return { png, width: Math.round(clip.width), height: Math.round(clip.height), contentRect };
  } finally {
    await browser.close();
  }
}

// `watermarkPath` comes from site.yml (`images.watermark`). Without one the
// diagram is returned as rendered, with no watermark.
export async function renderDiagramToPng(
  filePath: string,
  opts: { watermarkPath?: string | null } = {},
): Promise<{ png: Buffer; width: number; height: number }> {
  const { png, width, height, contentRect } = filePath.endsWith(".svg")
    ? { ...(await renderSvgFile(filePath)), contentRect: undefined }
    : await renderHtmlFile(filePath);
  return opts.watermarkPath
    ? applyWatermark(png, width, height, opts.watermarkPath, contentRect)
    : { png, width, height };
}

// The size of the box renderDiagramToPng would crop an HTML diagram to (the
// first <div> directly in <body>), or null when there is none or it has no
// size. Used by the Studio to check a generated diagram before showing it.
export async function measureHtmlCanvas(filePath: string): Promise<{ width: number; height: number } | null> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 3000 } });
    await page.goto("file://" + path.resolve(filePath));
    const box = await page.locator("body > div").first().boundingBox({ timeout: 5000 }).catch(() => null);
    return box && box.width >= 100 && box.height >= 50 ? { width: Math.round(box.width), height: Math.round(box.height) } : null;
  } finally {
    await browser.close();
  }
}
