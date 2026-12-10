import path from "node:path";
import { fileURLToPath } from "node:url";

// The Semipress checkout: the folder holding extensions.json and the root
// package.json. SEMI_REPO_ROOT overrides it (tests).
export function repoRoot(): string {
  return process.env.SEMI_REPO_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
}
