// Make diagram: builds the prompt and style brief, runs headless Claude Code
// (lib/claude.ts), checks its answer, renders drafts and saves the file into
// diagrams/<topic>/. Claude never writes files; the Studio does.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { DEFAULT_COLORS, DEFAULT_FONT_NAMES, getWatermark, measureHtmlCanvas, parseSiteYml, renderDiagramToPng } from "@semipress/cli/lib";
import { StudioError } from "./errors";
import { parseStructuredOutput, runClaude, type RunOptions } from "./claude";
import { erdPage, erdSource, isErdPage, type DiagramFormat, type ErdTheme } from "./diagram-text";
import { resolveDiagramPath } from "./diagrams";

export const NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;

export type StyleBrief = ErdTheme & {
  secondary: string | null;
  secondaryTint: string | null;
  canvasWidth: number;
  aspectRatios: string[];
  padding: number;
  clearWidthPct: number;
  clearHeightPct: number;
  // How content sits on the canvas: "centered" (the default) or "left".
  layout: "centered" | "left";
};

// 25% colour, 75% white.
export function tint(hex: string): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  const mix = (i: number) => Math.round(parseInt(full.slice(i, i + 2), 16) * 0.25 + 255 * 0.75);
  return `#${[0, 2, 4].map((i) => mix(i).toString(16).padStart(2, "0")).join("")}`;
}

export async function readStyleBrief(contentDir: string): Promise<StyleBrief> {
  const siteFile = path.join(contentDir, "site.yml");
  const site = await fs
    .readFile(siteFile, "utf8")
    .then((raw) => parseSiteYml(raw, siteFile))
    .catch(() => null);
  const style = (await fs
    .readFile(path.join(contentDir, "diagram-style.yml"), "utf8")
    .then((raw) => parseYaml(raw))
    .catch(() => null)) as {
    palette?: { background?: string; secondary?: string };
    canvas?: { width?: number; aspect_ratios?: string[]; padding?: number };
    layout?: string;
    watermark?: { clear_zone?: { width_pct?: number; height_pct?: number } };
  } | null;
  const colors = { ...DEFAULT_COLORS, ...(site?.theme?.colors ?? {}) };
  const accent = colors.accent;
  const secondary = style?.palette?.secondary ?? null;
  return {
    font: site?.theme?.fonts?.body?.name ?? DEFAULT_FONT_NAMES.body,
    text: colors.text,
    accent,
    accentTint: tint(accent),
    background: style?.palette?.background ?? "#ffffff",
    secondary,
    secondaryTint: secondary ? tint(secondary) : null,
    canvasWidth: style?.canvas?.width ?? 1600,
    aspectRatios: style?.canvas?.aspect_ratios ?? ["16:9", "4:3", "1:1"],
    padding: style?.canvas?.padding ?? 64,
    clearWidthPct: style?.watermark?.clear_zone?.width_pct ?? 20,
    clearHeightPct: style?.watermark?.clear_zone?.height_pct ?? 15,
    layout: style?.layout === "left" ? "left" : "centered",
  };
}

export function briefText(b: StyleBrief, format: DiagramFormat): string {
  const lines = [
    "Style brief:",
    `- Font: ${b.font}, loaded from Google Fonts with a <link>. Text colour ${b.text}.`,
    `- Main accent ${b.accent}; its tint for fills is ${b.accentTint} (25% colour, 75% white).`,
    b.secondary ? `- Second accent ${b.secondary} (tint ${b.secondaryTint}), only to tell two groups apart. No third hue: for 3+ groups vary the shade of one hue.` : "- One accent only. For several groups, vary its shade.",
    `- Background ${b.background}.`,
    "- Flat and minimal: no gradients, no shadows. Simple boxes and cards with clear labels rather than heavy notation, unless asked.",
  ];
  if (format === "canvas") {
    lines.push(
      `- Canvas: one root <div> directly inside <body>, ${b.canvasWidth} px wide, with a fixed pixel height giving one of these aspect ratios: ${b.aspectRatios.join(", ")}. ${b.padding} px padding inside it. position: relative.`,
      b.layout === "centered"
        ? "- Centre the content on the canvas: the whole group of elements has equal space on its left and right, and on its top and bottom. Size the canvas to the content rather than leaving one side empty."
        : "- Align the content to the left padding edge.",
      "- Build it from separate absolutely positioned elements (boxes, labels, lines), not one big SVG, so it's easy to adjust by hand. Small inline SVGs for connectors and icons are fine.",
      `- Leave the bottom-right ${b.clearWidthPct}% × ${b.clearHeightPct}% of the canvas empty: the publishing step adds the site's watermark there. Don't draw a watermark, logo or site name yourself.`,
      "- No scripts. No external resources except the Google Fonts link. body { margin: 0 }.",
    );
  } else {
    lines.push(
      "- Mermaid erDiagram syntax only, starting with the line `erDiagram`. The Studio wraps it in a page and applies the colours and font.",
      "- Name tables in lowercase with underscores. List each table's key attributes with their types and PK/FK/UK markers. Use crow's foot cardinality that matches the text.",
      "- Don't add a watermark, logo or site name.",
    );
  }
  return lines.join("\n");
}

export type DiagramRequest = {
  format: DiagramFormat;
  selection: string;
  title: string;
  body: string;
  instructions?: string;
  previous?: string; // the version being refined: HTML (canvas) or mermaid source (ERD)
  change?: string;
};

export function buildDiagramPrompt(req: DiagramRequest, brief: StyleBrief): string {
  const what =
    req.format === "canvas"
      ? "a diagram as a complete standalone HTML document"
      : "an entity relationship diagram as mermaid erDiagram source";
  const lines = [
    `You make diagrams for a blog post. Draw ${what} that explains the selected passage below to the post's readers.`,
    "Answer with JSON only, matching the schema you were given:",
    "- name: a short file name, lowercase letters, digits and underscores, no extension (for example workspace_membership_erd)",
    "- alt: alt text describing what the diagram shows, one sentence",
    "- caption: a short caption, sentence case, no full stop",
    `- content: ${req.format === "canvas" ? "the HTML document" : "the mermaid source"}`,
    "",
    briefText(brief, req.format),
    "",
    "Use the post's own terms and names. Don't add facts that aren't in the post.",
  ];
  if (req.instructions?.trim()) lines.push("", `Instructions from the author: ${req.instructions.trim()}`);
  if (req.previous) {
    lines.push(
      "",
      "You are revising an existing version of this diagram. Keep everything the change doesn't ask you to alter, including its name unless the change asks otherwise.",
      `Change requested: ${req.change?.trim() || "Improve it."}`,
      "",
      "Current version:",
      req.previous,
    );
  }
  lines.push("", "Selected passage:", req.selection, "", `Post title: ${req.title}`, "", "Post body (Markdown), for context:", req.body);
  return lines.join("\n");
}

export const DIAGRAM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "alt", "caption", "content"],
  properties: {
    name: { type: "string" },
    alt: { type: "string" },
    caption: { type: "string" },
    content: { type: "string" },
  },
};

export type DiagramAnswer = { name: string; alt: string; caption: string; content: string };

const UNUSABLE = "Claude's answer wasn't a usable diagram. Try again.";

export class UnusableDiagramError extends Error {
  constructor(readonly reason: string) {
    super(UNUSABLE);
  }
}

export function cleanName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.(html?|svg)$/, "")
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .slice(0, 80);
}

export function parseDiagramAnswer(stdout: string, format: DiagramFormat): DiagramAnswer {
  const v = parseStructuredOutput(stdout) as Partial<DiagramAnswer> | undefined;
  if (!v || typeof v.content !== "string") throw new UnusableDiagramError("the answer has no content");
  // Some answers wrap the code in a Markdown fence; take what's inside.
  const content = v.content.trim().replace(/^```[a-z]*\n([\s\S]*?)\n```$/i, "$1").trim();
  if (format === "canvas") {
    if (!/<body[\s>]/i.test(content)) throw new UnusableDiagramError("the content isn't an HTML document with a <body>");
  } else if (!/^erDiagram\b/.test(content)) {
    throw new UnusableDiagramError("the content doesn't start with erDiagram");
  }
  return { name: cleanName(String(v.name ?? "")) || "diagram", alt: String(v.alt ?? ""), caption: String(v.caption ?? ""), content };
}

// Where the last rejected answer is kept, so a failure can be looked into.
export const REJECTED_ANSWER_FILE = path.join(os.tmpdir(), "semipress-studio", "last-rejected-diagram.txt");

// The renderer crops an HTML diagram to the first <div> in <body>; check that
// box exists and has a size, the same way the renderer finds it.
async function checkCanvas(content: string, measure: typeof measureHtmlCanvas): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semipress-diagram-"));
  try {
    await fs.writeFile(path.join(dir, "check.html"), content, "utf8");
    if (!(await measure(path.join(dir, "check.html")))) {
      throw new UnusableDiagramError("the page has no sized <div> directly inside <body> for the renderer to crop to");
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export async function generateDiagram(
  contentDir: string,
  req: DiagramRequest,
  opts: RunOptions & { measure?: typeof measureHtmlCanvas } = {},
): Promise<DiagramAnswer & { prompt: string }> {
  const prompt = buildDiagramPrompt(req, await readStyleBrief(contentDir));
  const stdout = await runClaude(prompt, DIAGRAM_SCHEMA, { ...opts, feature: "Make diagram" });
  try {
    const answer = parseDiagramAnswer(stdout, req.format);
    if (req.format === "canvas") await checkCanvas(answer.content, opts.measure ?? measureHtmlCanvas);
    return { ...answer, prompt };
  } catch (err) {
    if (!(err instanceof UnusableDiagramError)) throw err;
    await fs.mkdir(path.dirname(REJECTED_ANSWER_FILE), { recursive: true });
    await fs.writeFile(REJECTED_ANSWER_FILE, `Reason: ${err.reason}\n\n${stdout}`, "utf8").catch(() => {});
    throw new Error(`Claude's answer wasn't a usable diagram (${err.reason}). Try again. The answer is saved in ${REJECTED_ANSWER_FILE}.`);
  }
}

// The prompt for Open in Claude Design, without running anything.
export async function diagramPrompt(contentDir: string, req: DiagramRequest): Promise<string> {
  return buildDiagramPrompt(req, await readStyleBrief(contentDir));
}

// The HTML file a version becomes: canvas HTML as is, ERD source wrapped.
export async function diagramFileContent(contentDir: string, format: DiagramFormat, content: string): Promise<string> {
  return format === "canvas" ? content : erdPage(content, await readStyleBrief(contentDir));
}

export async function listTopics(contentDir: string): Promise<string[]> {
  const entries = await fs.readdir(path.join(contentDir, "diagrams"), { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isDirectory() && NAME_RE.test(e.name)).map((e) => e.name).sort();
}

// An existing diagram, for Refine: its format and the content Claude revises.
export async function readDiagramSource(contentDir: string, src: string): Promise<{ format: DiagramFormat; content: string }> {
  const file = resolveDiagramPath(contentDir, src);
  if (!file.endsWith(".html")) throw new StudioError("Only HTML diagrams can be refined in the Studio", 422);
  const html = await fs.readFile(file, "utf8").catch(() => {
    throw new StudioError(`Diagram not found: ${src}`, 404);
  });
  if (isErdPage(html)) return { format: "erd", content: erdSource(html) ?? "" };
  if (html.length > 200_000) throw new StudioError("This diagram's file is too large to refine here. Open it in Claude Design instead.", 422);
  return { format: "canvas", content: html };
}

// Writes diagrams/<topic>/<name>.html. A new diagram never overwrites a file;
// refining (replace = the file's src) overwrites that one file only.
export async function saveDiagram(
  contentDir: string,
  input: { topic: string; name: string; format: DiagramFormat; content: string; replace?: string },
): Promise<{ src: string }> {
  if (!NAME_RE.test(input.topic)) throw new StudioError("Folder names use lowercase letters, digits, hyphens and underscores", 400);
  const name = cleanName(input.name);
  if (!NAME_RE.test(name)) throw new StudioError("File names use lowercase letters, digits, hyphens and underscores", 400);
  const src = input.replace ?? `diagrams/${input.topic}/${name}.html`;
  const file = resolveDiagramPath(contentDir, src);
  const exists = await fs.stat(file).then(
    () => true,
    () => false,
  );
  if (!input.replace && exists) throw new StudioError(`${src} already exists. Pick another file name.`, 409);
  if (input.replace && !exists) throw new StudioError(`Diagram not found: ${src}`, 404);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, await diagramFileContent(contentDir, input.format, input.content), "utf8");
  return { src };
}

// Renders an unsaved version through the real pipeline (crop, watermark).
export async function renderDraft(
  contentDir: string,
  format: DiagramFormat,
  content: string,
  render: typeof renderDiagramToPng = renderDiagramToPng,
): Promise<Buffer> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semipress-diagram-"));
  const file = path.join(dir, "draft.html");
  try {
    await fs.writeFile(file, await diagramFileContent(contentDir, format, content), "utf8");
    const watermark = await getWatermark(path.join(contentDir, "site.yml")).catch(() => null);
    const { png } = await render(file, { watermarkPath: watermark?.absPath ?? null });
    return png;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
