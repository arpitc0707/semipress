import { test } from "node:test";
import assert from "node:assert/strict";
import { bridgeMessage } from "../lib/panel-bridge.ts";

test("well-formed requests are answered with the call's result or error", async () => {
  const calls: unknown[] = [];
  const ok = await bridgeMessage({ id: "1", op: "read", args: { path: "a" } }, async (op, args) => {
    calls.push([op, args]);
    return { ok: true, result: { content: "A" } };
  });
  assert.deepEqual(ok, { id: "1", ok: true, result: { content: "A" } });
  assert.deepEqual(calls, [["read", { path: "a" }]]);
  const failed = await bridgeMessage({ id: "2", op: "read" }, async () => ({ ok: false, error: "Not found" }));
  assert.deepEqual(failed, { id: "2", ok: false, error: "Not found" });
});

test("malformed messages are ignored", async () => {
  const never = async () => {
    throw new Error("should not be called");
  };
  for (const data of [null, "x", { op: "read" }, { id: 1, op: "read" }, { id: "1" }]) {
    assert.equal(await bridgeMessage(data, never), null);
  }
});
