import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const isRoot = (dir: string) => fs.existsSync(path.join(dir, "extensions.json")) && fs.existsSync(path.join(dir, "supabase"));

// The Semipress checkout: the folder holding extensions.json and supabase/.
// SEMI_REPO_ROOT overrides it (tests). When this code is bundled (the Studio's
// Next server), its own location no longer says where the checkout is, so the
// lookup falls back to walking up from the working directory.
export function repoRoot(): string {
  if (process.env.SEMI_REPO_ROOT) return process.env.SEMI_REPO_ROOT;
  const fromHere = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  if (isRoot(fromHere)) return fromHere;
  for (let dir = process.cwd(); ; ) {
    if (isRoot(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return fromHere;
    dir = parent;
  }
}
