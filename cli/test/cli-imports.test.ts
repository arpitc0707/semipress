// cli/test/cli-imports.test.ts
// The generated registry imports every installed extension package, so a
// missing or broken package would fail any module that imports it. Only the
// commands that need extensions may load it, and only when they run: the
// entrypoint and `semi extension` must never import it statically.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const cliDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = path.join(cliDir, "src");
const GENERATED = path.join(src, "extensions.generated.ts");

// Static value imports (not `import type`, not dynamic `import()`), followed transitively.
async function staticGraph(start: string): Promise<Set<string>> {
  const seen = new Set<string>();
  const queue = [start];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = await fs.readFile(file, "utf8");
    for (const m of code.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+["'](\.[^"']+)["']/gms)) {
      const target = path.resolve(path.dirname(file), m[1]).replace(/\.js$/, ".ts");
      queue.push(target);
    }
  }
  return seen;
}

test("the CLI entrypoint never statically imports the generated extension registry", async () => {
  const graph = await staticGraph(path.join(src, "index.ts"));
  assert.ok(graph.has(path.join(src, "extensions", "commands.ts")), "sanity: the walk reaches commands.ts");
  assert.ok(!graph.has(GENERATED), `reachable: ${[...graph].map((f) => path.relative(src, f)).join(", ")}`);
});

test("the extension commands never import the generated extension registry", async () => {
  for (const start of ["commands.ts", "registry.ts", "site-entry.ts"]) {
    assert.ok(!(await staticGraph(path.join(src, "extensions", start))).has(GENERATED), start);
  }
});

async function runCli(args: string[], env: Record<string, string>) {
  try {
    const { stdout, stderr } = await run("node", ["--import", "tsx", path.join(src, "index.ts"), ...args], { cwd: cliDir, env: { ...process.env, ...env } });
    return { stdout, stderr, exitCode: 0 };
  } catch (err) {
    const e = err as { stdout: string; stderr: string; code: number };
    return { stdout: e.stdout, stderr: e.stderr, exitCode: e.code };
  }
}

test("`semi extension regenerate` with a missing package fails with a config error, not a crash", async () => {
  const repo = await fs.mkdtemp(path.join(os.tmpdir(), "semi-repo-"));
  await fs.writeFile(path.join(repo, "extensions.json"), JSON.stringify({ extensions: [{ id: "gone", package: "semipress-ext-gone" }] }));
  const r = await runCli(["extension", "regenerate"], { SEMI_REPO_ROOT: repo });
  assert.equal(r.exitCode, 4, r.stderr);
  assert.match(r.stderr, /semipress-ext-gone/);
});

test("a corrupt extensions.json is a config error naming the file", async () => {
  const repo = await fs.mkdtemp(path.join(os.tmpdir(), "semi-repo-"));
  await fs.writeFile(path.join(repo, "extensions.json"), "{ not json");
  const r = await runCli(["extension", "list"], { SEMI_REPO_ROOT: repo });
  assert.equal(r.exitCode, 4, r.stderr);
  assert.match(r.stderr, /extensions\.json/);
});
