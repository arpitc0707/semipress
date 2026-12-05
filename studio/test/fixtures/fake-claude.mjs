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
const structured_output = {
  description: "A fake description.",
  summary: "A fake summary.",
  answers: ["What is a fake?"],
  faq: [{ q: "Is this fake?", a: "Yes." }],
  topics: ["testing"],
};
console.log(JSON.stringify({ type: "result", is_error: false, result: JSON.stringify(structured_output), structured_output }));
