import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { parseStudioFlags, checkStudioPrereqs, portIsFree, studioChildEnv } from "../src/studio-command.ts";
import { ConfigError, UsageError, ValidationError } from "../src/errors.ts";

const FULL_ENV = { SUPABASE_URL: "u", SUPABASE_SERVICE_ROLE_KEY: "k", SUPABASE_DB_URL: "d" };

test("parses flags with defaults", () => {
  assert.deepEqual(parseStudioFlags(["--content-dir", "~/x"]), { contentDir: "~/x", port: 4000, open: true, help: false });
  assert.deepEqual(parseStudioFlags(["--content-dir", "x", "--port", "4100", "--no-open"]), { contentDir: "x", port: 4100, open: false, help: false });
});

test("rejects a bad port", () => {
  assert.throws(() => parseStudioFlags(["--port", "abc"]), UsageError);
  assert.throws(() => parseStudioFlags(["--port", "70000"]), UsageError);
});

test("checks the content folder and credentials", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-studio-"));
  await assert.rejects(checkStudioPrereqs(path.join(dir, "missing"), FULL_ENV), ValidationError);
  await assert.rejects(checkStudioPrereqs(dir, FULL_ENV), /No site\.yml/);
  await fs.writeFile(path.join(dir, "site.yml"), "site_title: T\n");
  await assert.rejects(checkStudioPrereqs(dir, { SUPABASE_URL: "u" }), (err: Error) => {
    assert.ok(err instanceof ConfigError);
    assert.match(err.message, /SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL/);
    return true;
  });
  assert.equal(await checkStudioPrereqs(dir, FULL_ENV), path.resolve(dir));
  await fs.rm(dir, { recursive: true, force: true });
});

test("detects a port in use", async () => {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as net.AddressInfo;
  assert.equal(await portIsFree(port), false);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  assert.equal(await portIsFree(port), true);
});

test("the Studio child never inherits STUDIO_FAKE_PUBLISH but keeps other variables", () => {
  const env = studioChildEnv({ STUDIO_FAKE_PUBLISH: "1", STUDIO_CLAUDE_BIN: "/bin/c", PATH: "/usr/bin" }, "/content", "tok");
  assert.equal(env.STUDIO_FAKE_PUBLISH, undefined);
  assert.equal(env.STUDIO_CLAUDE_BIN, "/bin/c");
  assert.equal(env.PATH, "/usr/bin");
  assert.equal(env.STUDIO_CONTENT_DIR, "/content");
  assert.equal(env.STUDIO_TOKEN, "tok");
});

test("the exit line says why the Studio stopped", async () => {
  const { studioExitReason } = await import("../src/studio-command.ts");
  assert.match(studioExitReason("SIGINT", { code: 0, signal: null }), /Ctrl\+C/);
  assert.match(studioExitReason("SIGTERM", { code: null, signal: "SIGTERM" }), /received SIGTERM.*signal SIGTERM/);
  assert.match(studioExitReason("SIGHUP", { code: 0, signal: null }), /received SIGHUP.*closed terminal/);
  assert.match(studioExitReason(null, { code: 1, signal: null }), /exited on its own with code 1/);
});
