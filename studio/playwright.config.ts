import path from "node:path";
import { defineConfig } from "@playwright/test";
import { CONTENT_DIR, TOKEN } from "./e2e/paths.mjs";

const PORT = 4100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  // The Studio runs on Next's dev server, which compiles each page on its first
  // visit; that first compile can outlast the default 5 s wait.
  expect: { timeout: 15_000 },
  // Compiles every page once before the first test (see e2e/warm-up.mjs).
  globalSetup: "./e2e/warm-up.mjs",
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  webServer: {
    command: `node e2e/reset-content.mjs && next dev -H 127.0.0.1 -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      STUDIO_CONTENT_DIR: CONTENT_DIR,
      STUDIO_TOKEN: TOKEN,
      STUDIO_FAKE_PUBLISH: "1", // never publish to a real database from tests
      STUDIO_CLAUDE_BIN: path.resolve("test/fixtures/fake-claude.mjs"),
      // Diagram image URLs point here; nothing listens, so diagrams read as not
      // online yet. Never a real Supabase project.
      SUPABASE_URL: "http://127.0.0.1:9",
    },
  },
});
