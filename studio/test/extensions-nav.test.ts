import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { navPanels } from "../lib/extensions.ts";

const registry = [
  {
    id: "hello",
    package: "semipress-ext-hello",
    meta: { id: "hello", apiVersion: 1 },
    studio: { panel: { label: "Hello", entry: "panel/index.html" } },
  },
] as never;

test("navPanels lists enabled panels for the header, computed on the server", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-nav-"));
  await fs.writeFile(path.join(dir, "site.yml"), "site_title: T\nhero:\n  headline: H\nextensions:\n  hello: {}\n");
  assert.deepEqual(await navPanels(dir, registry), [{ id: "hello", label: "Hello" }]);
});

test("navPanels is empty, never an error, without a content folder", async () => {
  assert.deepEqual(await navPanels(undefined, registry), []);
});
