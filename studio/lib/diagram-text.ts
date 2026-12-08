// Text helpers for Make diagram that run in the browser as well as on the
// server: finding and writing ::diagram lines, and the ERD page wrapper.

export type DiagramFormat = "canvas" | "erd";
export type DiagramAttrs = { src: string; alt: string; caption: string };

const DIAGRAM_LINE_RE = /^::diagram\{(.*)\}\s*$/;
const ATTR_RE = /(\w+)="([^"]*)"/g;

// The ::diagram line holding `cursor`, with its attributes and position.
export function diagramLineAt(body: string, cursor: number): (DiagramAttrs & { start: number; end: number }) | null {
  const start = body.lastIndexOf("\n", cursor - 1) + 1;
  const nl = body.indexOf("\n", cursor);
  const end = nl === -1 ? body.length : nl;
  const m = DIAGRAM_LINE_RE.exec(body.slice(start, end));
  if (!m) return null;
  const attrs: Record<string, string> = {};
  for (const [, key, value] of m[1].matchAll(ATTR_RE)) attrs[key] = value;
  if (!attrs.src) return null;
  return { src: attrs.src, alt: attrs.alt ?? "", caption: attrs.caption ?? "", start, end };
}

// Directive attribute values are double-quoted, so a double quote inside one
// becomes a single quote.
const attr = (value: string) => value.replace(/"/g, "'").replace(/\s*\n\s*/g, " ").trim();

export function formatDiagramLine({ src, alt, caption }: DiagramAttrs): string {
  return `::diagram{src="${attr(src)}" alt="${attr(alt)}" caption="${attr(caption)}"}`;
}

// Inserts `line` as its own paragraph after the paragraph holding `at` (the
// end of the selection). Returns the new body and where the line starts.
export function insertDiagramLine(body: string, at: number, line: string): { body: string; start: number } {
  const blank = body.indexOf("\n\n", at);
  const end = blank === -1 ? body.replace(/\s+$/, "").length : blank;
  const before = body.slice(0, end);
  const after = body.slice(end).replace(/^\n*/, "");
  const start = before.length + 2;
  return { body: after ? `${before}\n\n${line}\n\n${after}` : `${before}\n\n${line}\n`, start };
}

export function replaceLine(body: string, start: number, end: number, line: string): string {
  return body.slice(0, start) + line + body.slice(end);
}

// The topic folder this post's diagrams use most, if any.
export function defaultTopic(body: string): string | null {
  const counts = new Map<string, number>();
  for (const [, topic] of body.matchAll(/::diagram\{[^}]*src="diagrams\/([^/"]+)\//g)) counts.set(topic, (counts.get(topic) ?? 0) + 1);
  let best: string | null = null;
  for (const [topic, n] of counts) if (best === null || n > counts.get(best)!) best = topic;
  return best;
}

export const ERD_MARKER = "<!-- semipress:erd -->";

export type ErdTheme = { font: string; text: string; accent: string; accentTint: string; background: string };

// A small page that draws a mermaid ERD into #erd, which the renderer crops
// to the drawn SVG. The source sits in a <script type="text/plain"> block so
// it can be read back for refining.
export function erdPage(source: string, theme: ErdTheme): string {
  const esc = (s: string) => s.replace(/<\/script/gi, "<\\/script");
  // ER diagrams read mainBkg/nodeBorder and the attribute row colours, not
  // only the primary* variables.
  const vars = {
    fontFamily: `${theme.font}, sans-serif`,
    fontSize: "18px",
    background: theme.background,
    primaryColor: theme.accentTint,
    primaryBorderColor: theme.accent,
    primaryTextColor: theme.text,
    mainBkg: theme.accentTint,
    nodeBorder: theme.accent,
    lineColor: theme.accent,
    textColor: theme.text,
    attributeBackgroundColorOdd: "#ffffff",
    attributeBackgroundColorEven: "#ffffff",
    edgeLabelBackground: theme.background,
  };
  return `<!doctype html>
${ERD_MARKER}
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(theme.font)}:wght@400;600;700&display=swap">
<style>#erd .labelBkg, #erd .edgeLabel { background: transparent !important; } #erd .edgeLabel p { color: ${theme.text}; }</style>
</head>
<body style="margin:0;background:${theme.background}">
<div id="erd"></div>
<script type="text/plain" id="erd-source">
${esc(source.trim())}
</script>
<script type="module">
import mermaid from "https://esm.sh/mermaid@11/dist/mermaid.esm.min.mjs";
mermaid.initialize({ startOnLoad: false, theme: "base", themeVariables: ${JSON.stringify(vars)} });
// Measure text only once the font has loaded, or labels get clipped.
await document.fonts.load(${JSON.stringify(`18px "${theme.font}"`)});
await document.fonts.ready;
const source = document.getElementById("erd-source").textContent;
const { svg } = await mermaid.render("erd-svg", source);
document.getElementById("erd").innerHTML = svg;
// Mermaid 11 writes its default ER colours straight onto the shapes,
// ignoring the theme variables, so map them to the house colours here.
const recolor = { "#9370DB": ${JSON.stringify(theme.accent)}, "#ECECFF": ${JSON.stringify(theme.accentTint)} };
for (const el of document.querySelectorAll("#erd svg [fill], #erd svg [stroke]")) {
  for (const attr of ["fill", "stroke"]) {
    const value = el.getAttribute(attr);
    if (value && recolor[value]) el.setAttribute(attr, recolor[value]);
    else if (value && value.startsWith("hsl(240")) el.setAttribute(attr, "#ffffff");
  }
}
</script>
</body>
</html>
`;
}

export function isErdPage(html: string): boolean {
  return html.includes(ERD_MARKER);
}

export function erdSource(html: string): string | null {
  const m = /<script type="text\/plain" id="erd-source">\n?([\s\S]*?)\n?<\/script>/.exec(html);
  return m ? m[1].replace(/<\\\/script/gi, "</script").trim() : null;
}
