#!/usr/bin/env node
// Stands in for `claude` in tests: checks the flags the Studio must pass and prints a fixed answer.
const args = process.argv.slice(2);
if (args[0] === "--version") {
  console.log("0.0.0 (fake)");
  process.exit(0);
}
for (const flag of ["-p", "--output-format", "--json-schema", "--no-session-persistence", "--tools"]) {
  if (!args.includes(flag)) {
    console.error(`fake-claude: missing ${flag}`);
    process.exit(2);
  }
}
if (args[args.indexOf("--tools") + 1] !== "") {
  console.error("fake-claude: tools must be disabled");
  process.exit(2);
}
const prompt = args[args.indexOf("-p") + 1];
if (prompt.includes("PLEASE FAIL")) {
  console.log(JSON.stringify({ type: "result", is_error: true, result: "fake failure" }));
  process.exit(1);
}
const schema = JSON.parse(args[args.indexOf("--json-schema") + 1]);
if (schema.properties?.content) {
  // Make diagram. A revision says which change it made, so tests can tell versions apart.
  const change = /Change requested: (.*)/.exec(prompt)?.[1] ?? "";
  const erd = prompt.includes("mermaid erDiagram source");
  const content = erd
    ? `erDiagram\n  WORKSPACE ||--o{ MEMBER : has`
    : `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><div style="position:relative;width:1600px;height:900px;background:#fbeedb"><p style="position:absolute;left:64px;top:64px">${change ? `Revised: ${change}` : "First draft"}</p></div></body></html>`;
  const structured_output = { name: erd ? "Workspace Member ERD" : "fake_diagram", alt: "A fake diagram", caption: "A fake caption", content };
  console.log(JSON.stringify({ type: "result", is_error: false, result: JSON.stringify(structured_output), structured_output }));
  process.exit(0);
}
const all = {
  description: "A fake description.",
  summary: "A fake summary.",
  answers: ["What is a fake?"],
  faq: [{ q: "Is this fake?", a: "Yes." }],
  topics: ["testing"],
};
// Answer only the fields the schema asks for, as Claude does.
const structured_output = Object.fromEntries(Object.keys(schema.properties ?? all).map((k) => [k, all[k]]));
console.log(JSON.stringify({ type: "result", is_error: false, result: JSON.stringify(structured_output), structured_output }));
