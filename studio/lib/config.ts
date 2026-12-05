import path from "node:path";

export function getContentDir(): string {
  const dir = process.env.STUDIO_CONTENT_DIR;
  if (!dir) throw new Error("STUDIO_CONTENT_DIR is not set. Start the Studio with `semi studio --content-dir <path>`.");
  return path.resolve(dir);
}
