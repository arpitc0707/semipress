import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBody } from "../src/content/parse-markdown.ts";

test("parses a prompt container directive", () => {
  const tree = parseBody([
    ':::prompt{title="Example"}',
    "Do the thing.",
    ":::",
    "",
  ].join("\n"));

  const prompt = tree.children.find((n: any) => n.type === "containerDirective");
  assert.ok(prompt, "expected a containerDirective node");
  assert.equal((prompt as any).name, "prompt");
  assert.equal((prompt as any).attributes.title, "Example");
});

test("parses a diagram leaf directive", () => {
  const tree = parseBody('::diagram{src="diagrams/x.html" alt="X" caption="Y"}\n');
  const diagram = tree.children.find((n: any) => n.type === "leafDirective");
  assert.ok(diagram, "expected a leafDirective node");
  assert.equal((diagram as any).name, "diagram");
  assert.equal((diagram as any).attributes.src, "diagrams/x.html");
});

test("parses plain paragraphs and headings normally", () => {
  const tree = parseBody("## Heading\n\nA paragraph.\n");
  assert.equal(tree.children[0].type, "heading");
  assert.equal(tree.children[1].type, "paragraph");
});
