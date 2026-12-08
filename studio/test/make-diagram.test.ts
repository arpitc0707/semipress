import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  briefText,
  buildDiagramPrompt,
  cleanName,
  generateDiagram,
  REJECTED_ANSWER_FILE,
  parseDiagramAnswer,
  readDiagramSource,
  readStyleBrief,
  saveDiagram,
  tint,
} from "../lib/make-diagram.ts";
import { defaultTopic, diagramLineAt, erdPage, erdSource, formatDiagramLine, insertDiagramLine } from "../lib/diagram-text.ts";
import { StudioError } from "../lib/errors.ts";

const FAKE_CLAUDE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "fake-claude.mjs");
const CANVAS = '<!doctype html><html><body style="margin:0"><div style="position:relative;width:1600px;height:900px"></div></body></html>';
const answer = (v: object) => JSON.stringify({ structured_output: v });

async function contentDir(files: Record<string, string> = {}): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-diagram-"));
  for (const [rel, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await fs.writeFile(path.join(dir, rel), text);
  }
  return dir;
}

test("tint is 25% colour, 75% white", () => {
  assert.equal(tint("#2f6e57"), "#cbdbd5");
  assert.equal(tint("#c9892f"), "#f2e2cb");
});

test("the style brief takes the theme from site.yml and the rest from diagram-style.yml", async () => {
  const dir = await contentDir({
    "site.yml": "site_title: T\nhero:\n  headline: H\ntheme:\n  colors:\n    accent: '#c9892f'\n",
    "diagram-style.yml": "palette:\n  background: '#fbeedb'\n  secondary: '#2f6e57'\ncanvas:\n  width: 1600\n",
  });
  const b = await readStyleBrief(dir);
  assert.equal(b.accent, "#c9892f");
  assert.equal(b.accentTint, "#f2e2cb");
  assert.equal(b.background, "#fbeedb");
  assert.equal(b.font, "Inter");
  const text = briefText(b, "canvas");
  assert.match(text, /bottom-right 20% × 15%/);
  assert.match(text, /Don't draw a watermark, logo or site name yourself/);
  assert.match(text, /separate absolutely positioned elements/);
  assert.equal(b.layout, "centered");
  assert.match(text, /Centre the content on the canvas/);
  assert.match(briefText(b, "erd"), /erDiagram/);
});

test("the prompt carries the selection, the post and, when refining, the version and the change", async () => {
  const brief = await readStyleBrief(await contentDir());
  const p = buildDiagramPrompt({ format: "canvas", selection: "Users join workspaces.", title: "T", body: "Body text.", previous: CANVAS, change: "make it top-down" }, brief);
  assert.match(p, /Selected passage:\nUsers join workspaces\./);
  assert.match(p, /Post body \(Markdown\), for context:\nBody text\./);
  assert.match(p, /Change requested: make it top-down/);
  assert.ok(p.includes(CANVAS));
});

test("answers are checked: a canvas needs a fixed-width root div, an ERD needs erDiagram", () => {
  assert.equal(parseDiagramAnswer(answer({ name: "A b.html", alt: "a", caption: "c", content: CANVAS }), "canvas").name, "a_b");
  assert.throws(() => parseDiagramAnswer(answer({ name: "x", alt: "", caption: "", content: "<svg></svg>" }), "canvas"), /usable diagram/);
  assert.equal(parseDiagramAnswer(answer({ name: "x", alt: "", caption: "", content: "erDiagram\n  A ||--o{ B : has" }), "erd").content.startsWith("erDiagram"), true);
  assert.throws(() => parseDiagramAnswer(answer({ name: "x", alt: "", caption: "", content: "graph TD" }), "erd"), /usable diagram/);
  assert.equal(cleanName("Workspace Member ERD"), "workspace_member_erd");
});

test("an ERD page round-trips its mermaid source", () => {
  const source = "erDiagram\n  A ||--o{ B : has";
  const html = erdPage(source, { font: "Inter", text: "#111", accent: "#2f6e57", accentTint: "#cbdbd5", background: "#fff" });
  assert.match(html, /<div id="erd"><\/div>/);
  assert.equal(erdSource(html), source);
});

test("::diagram lines: found at the cursor, inserted after the selected paragraph", () => {
  const line = formatDiagramLine({ src: "diagrams/t/a.html", alt: 'Say "hi"', caption: "Cap" });
  assert.equal(line, `::diagram{src="diagrams/t/a.html" alt="Say 'hi'" caption="Cap"}`);
  const body = `First para\nstill first.\n\nSecond.\n`;
  const { body: next } = insertDiagramLine(body, 3, line);
  assert.equal(next, `First para\nstill first.\n\n${line}\n\nSecond.\n`);
  const found = diagramLineAt(next, next.indexOf("::diagram") + 4);
  assert.equal(found?.src, "diagrams/t/a.html");
  assert.equal(found?.alt, "Say 'hi'");
  assert.equal(diagramLineAt(next, 2), null);
  assert.equal(insertDiagramLine("Only.", 2, line).body, `Only.\n\n${line}\n`);
});

test("the default folder is the one the post's diagrams use most", () => {
  const body = '::diagram{src="diagrams/a/x.html"}\n::diagram{src="diagrams/b/y.html"}\n::diagram{src="diagrams/b/z.html"}';
  assert.equal(defaultTopic(body), "b");
  assert.equal(defaultTopic("No diagrams."), null);
});

test("saving: a new diagram never overwrites; refining overwrites its own file", async () => {
  const dir = await contentDir();
  const { src } = await saveDiagram(dir, { topic: "schema-design", name: "first", format: "canvas", content: CANVAS });
  assert.equal(src, "diagrams/schema-design/first.html");
  await assert.rejects(saveDiagram(dir, { topic: "schema-design", name: "first", format: "canvas", content: CANVAS }), (e: StudioError) => e.status === 409);
  await saveDiagram(dir, { topic: "x", name: "ignored", format: "canvas", content: CANVAS.replace("900px", "1200px"), replace: src });
  assert.match(await fs.readFile(path.join(dir, src), "utf8"), /1200px/);
  await assert.rejects(saveDiagram(dir, { topic: "Bad Topic", name: "n", format: "canvas", content: CANVAS }), (e: StudioError) => e.status === 400);
  const erd = await saveDiagram(dir, { topic: "schema-design", name: "erd", format: "erd", content: "erDiagram\n  A ||--o{ B : has" });
  assert.deepEqual(await readDiagramSource(dir, erd.src), { format: "erd", content: "erDiagram\n  A ||--o{ B : has" });
  assert.equal((await readDiagramSource(dir, src)).format, "canvas");
});

test("generates through the fake claude, which checks the flags", async () => {
  const dir = await contentDir();
  const r = await generateDiagram(dir, { format: "canvas", selection: "Users.", title: "T", body: "B" }, { bin: FAKE_CLAUDE });
  assert.equal(r.name, "fake_diagram");
  assert.match(r.content, /First draft/);
  const v2 = await generateDiagram(dir, { format: "canvas", selection: "Users.", title: "T", body: "B", previous: r.content, change: "bigger" }, { bin: FAKE_CLAUDE });
  assert.match(v2.content, /Revised: bigger/);
});

test("a canvas sized in a <style> block is accepted; a page with no sized root div is rejected and saved", async () => {
  const dir = await contentDir();
  const bin = path.join(dir, "claude.mjs");
  const reply = (content: string) =>
    `#!/usr/bin/env node\nconsole.log(JSON.stringify({ structured_output: { name: "n", alt: "a", caption: "c", content: ${JSON.stringify(content)} } }));\n`;
  const styled = '<!doctype html><html><head><style>.canvas{position:relative;width:1600px;height:900px}</style></head><body><div class="canvas"></div></body></html>';
  await fs.writeFile(bin, reply(styled), { mode: 0o755 });
  const ok = await generateDiagram(dir, { format: "canvas", selection: "S", title: "T", body: "B" }, { bin });
  assert.equal(ok.content, styled);

  await fs.writeFile(bin, reply("<!doctype html><html><body><p>No canvas</p></body></html>"), { mode: 0o755 });
  await assert.rejects(generateDiagram(dir, { format: "canvas", selection: "S", title: "T", body: "B" }, { bin }), /no sized <div>.*saved in/s);
  assert.match(await fs.readFile(REJECTED_ANSWER_FILE, "utf8"), /No canvas/);
});
