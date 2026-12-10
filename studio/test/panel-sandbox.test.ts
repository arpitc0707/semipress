import { test } from "node:test";
import assert from "node:assert/strict";
import { assetHeaders, panelSandbox } from "../lib/panel-sandbox.ts";

test("panelSandbox allows scripts plus only the declared downloads and popups", () => {
  assert.equal(panelSandbox([]), "allow-scripts");
  assert.equal(panelSandbox(["downloads", "popups", "same-origin", "top-navigation"]), "allow-scripts allow-downloads allow-popups");
});

test("panel files are served with a sandbox CSP so a direct visit never runs with the Studio's origin", () => {
  const headers = assetHeaders("/x/panel/index.html", ["popups"]);
  assert.equal(headers["content-security-policy"], "sandbox allow-scripts allow-popups");
  assert.equal(headers["content-type"], "text/html; charset=utf-8");
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.equal(assetHeaders("/x/a.bin", [])["content-type"], "application/octet-stream");
  assert.equal(assetHeaders("/x/a.bin", [])["content-security-policy"], "sandbox allow-scripts");
});
