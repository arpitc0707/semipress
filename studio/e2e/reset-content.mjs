// Copies the fixture content to a fresh Git repository before the server starts.
import { chmodSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONTENT_DIR } from "./paths.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
rmSync(path.dirname(CONTENT_DIR), { recursive: true, force: true });
mkdirSync(path.dirname(CONTENT_DIR), { recursive: true });
cpSync(path.join(here, "fixtures", "content"), CONTENT_DIR, { recursive: true });
chmodSync(path.join(here, "..", "test", "fixtures", "fake-claude.mjs"), 0o755);

const git = (...args) => execFileSync("git", args, { cwd: CONTENT_DIR, stdio: "ignore" });
git("init", "-q", "-b", "main");
git("config", "user.name", "Studio E2E");
git("config", "user.email", "e2e@example.com");
git("config", "commit.gpgsign", "false");
git("add", ".");
git("-c", "commit.gpgsign=false", "commit", "-q", "--no-verify", "-m", "Fixture content");
