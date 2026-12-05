import os from "node:os";
import path from "node:path";

// A fixed path, so the config, the reset script and the tests agree.
export const CONTENT_DIR = path.join(os.tmpdir(), "semipress-studio-e2e", "content");
export const TOKEN = "e2e-token";
