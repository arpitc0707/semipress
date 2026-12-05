import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { getWatermark, renderDiagramToPng } from "@semipress/cli/lib";
import { StudioError } from "./errors";

// Same rule as the sync: exactly diagrams/<topic>/<file>.
const DIAGRAM_SRC_RE = /^diagrams\/[^/]+\/[^/]+$/;
const cache = new Map<string, Buffer>();

export function resolveDiagramPath(contentDir: string, src: string): string {
  if (!DIAGRAM_SRC_RE.test(src) || src.split("/").includes("..")) {
    throw new StudioError(`Invalid diagram path "${src}"`, 400);
  }
  return path.join(contentDir, src);
}

export async function renderDiagramPreview(
  contentDir: string,
  src: string,
  render: typeof renderDiagramToPng = renderDiagramToPng,
): Promise<Buffer> {
  const file = resolveDiagramPath(contentDir, src);
  const bytes = await fs.readFile(file).catch(() => {
    throw new StudioError(`Diagram not found: ${src}`, 404);
  });
  const watermark = await getWatermark(path.join(contentDir, "site.yml")).catch(() => null);
  const key = createHash("sha256").update(src).update(bytes).update(watermark?.bytes ?? "").digest("hex");
  const cached = cache.get(key);
  if (cached) return cached;
  const { png } = await render(file, { watermarkPath: watermark?.absPath ?? null });
  cache.set(key, png);
  return png;
}
