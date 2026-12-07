// Copies the fixture content to a fresh Git repository before the server starts.
import { chmodSync, cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONTENT_DIR } from "./paths.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
rmSync(path.dirname(CONTENT_DIR), { recursive: true, force: true });
mkdirSync(path.dirname(CONTENT_DIR), { recursive: true });
cpSync(path.join(here, "fixtures", "content"), CONTENT_DIR, { recursive: true });
// A real font for the theme tests, shared with the CLI's tests (OFL-licensed).
mkdirSync(path.join(CONTENT_DIR, "assets", "fonts"), { recursive: true });
cpSync(
  path.join(here, "..", "..", "cli", "test", "fixtures", "fonts", "inter-variable.woff2"),
  path.join(CONTENT_DIR, "assets", "fonts", "inter.woff2"),
);
// A 1×1 PNG for the logo picker test.
writeFileSync(
  path.join(CONTENT_DIR, "assets", "logo.png"),
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
);
chmodSync(path.join(here, "..", "test", "fixtures", "fake-claude.mjs"), 0o755);

const git = (...args) => execFileSync("git", args, { cwd: CONTENT_DIR, stdio: "ignore" });
git("init", "-q", "-b", "main");
git("config", "user.name", "Studio E2E");
git("config", "user.email", "e2e@example.com");
git("config", "commit.gpgsign", "false");
git("add", ".");
git("-c", "commit.gpgsign=false", "commit", "-q", "--no-verify", "-m", "Fixture content");
