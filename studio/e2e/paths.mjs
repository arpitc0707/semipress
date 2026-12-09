import os from "node:os";
import path from "node:path";

// Fixed by default, so the config, the reset script and the tests agree.
// Two runs at once (two checkouts or sessions) would share the port and wipe
// each other's content folder; give one of them its own with
// STUDIO_E2E_PORT=4200 STUDIO_E2E_DIR=/some/empty/folder.
export const CONTENT_DIR = path.join(process.env.STUDIO_E2E_DIR ?? path.join(os.tmpdir(), "semipress-studio-e2e"), "content");
export const PORT = Number(process.env.STUDIO_E2E_PORT ?? 4100);
export const TOKEN = "e2e-token";
