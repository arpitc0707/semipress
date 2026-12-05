import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSuggestPrompt, isClaudeAvailable, parseClaudeOutput, suggestMetadata, SuggestUnavailableError } from "../lib/suggest.ts";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "fake-claude.mjs");
const input = { body: "Post body.", frontmatter: { title: "T" }, fieldHelp: { answers: "Questions this post answers" } };

test("the prompt includes the body, field help and instructions", () => {
  const prompt = buildSuggestPrompt({ ...input, instructions: "Make it punchier" });
  assert.match(prompt, /Post body\./);
  assert.match(prompt, /answers: Questions this post answers/);
  assert.match(prompt, /Make it punchier/);
  assert.doesNotMatch(buildSuggestPrompt(input), /Extra instructions/);
});

test("parses structured_output, or JSON inside result", () => {
  const value = { description: "d", summary: "s", answers: [], faq: [], topics: [] };
  assert.deepEqual(parseClaudeOutput(JSON.stringify({ structured_output: value })), value);
  assert.deepEqual(parseClaudeOutput(JSON.stringify({ result: JSON.stringify(value) })), value);
  assert.throws(() => parseClaudeOutput("not json"), /isn't JSON/);
  assert.throws(() => parseClaudeOutput(JSON.stringify({ is_error: true, result: "boom" })), /boom/);
  assert.throws(() => parseClaudeOutput(JSON.stringify({ structured_output: { description: "d" } })), /missing/);
});

test("runs the fake claude end to end", async () => {
  const suggestion = await suggestMetadata(input, { bin: FAKE });
  assert.equal(suggestion.description, "A fake description.");
  assert.deepEqual(suggestion.faq, [{ q: "Is this fake?", a: "Yes." }]);
});

test("reports Claude's own error message", async () => {
  await assert.rejects(suggestMetadata({ ...input, body: "PLEASE FAIL" }, { bin: FAKE }), /fake failure/);
});

test("a missing claude command is reported as unavailable", async () => {
  await assert.rejects(suggestMetadata(input, { bin: "/nonexistent/claude" }), SuggestUnavailableError);
  assert.equal(await isClaudeAvailable("/nonexistent/claude"), false);
  assert.equal(await isClaudeAvailable(FAKE), true);
});
