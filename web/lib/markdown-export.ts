// Plain-Markdown views of the site for AI tools and agents: /p/<slug>.md (one
// post, with the fields readers never see: questions it answers and FAQ) and
// /llms.txt (an overview with a one-line entry per post, per llmstxt.org).

const FENCE = /^\s*(```|~~~)/;
const DIAGRAM = /^::diagram\{(.*)\}\s*$/;
const PROMPT_OPEN = /^:::prompt(?:\{(.*)\})?\s*$/;
const PROMPT_CLOSE = /^:::\s*$/;

function attrs(source: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of (source ?? "").matchAll(/([\w-]+)=(?:"([^"]*)"|'([^']*)'|([^\s}]+))/g)) {
    out[m[1]] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return out;
}

// Site-relative links and images ("/p/x", "/a.png") made absolute, so the
// Markdown still works when an agent reads it on its own.
function absolutize(line: string, base: string): string {
  return line.replace(/\]\(\/(?!\/)/g, `](${base}/`);
}

// A post body as plain Markdown: ::diagram lines become images with their
// public PNG (left out when the diagram has none), :::prompt blocks become
// blockquotes led by their title, as on the site. Code blocks are untouched.
export function plainBody(body: string, base: string, diagramUrls: Map<string, string>): string {
  const out: string[] = [];
  let inFence = false;
  let prompt: string[] | null = null;
  let dropBlank = false;

  for (const line of body.split("\n")) {
    if (FENCE.test(line)) inFence = !inFence;
    if (inFence || FENCE.test(line)) {
      (prompt ?? out).push(line);
      continue;
    }
    if (prompt) {
      if (PROMPT_CLOSE.test(line)) {
        out.push(...prompt.map((l) => (l ? `> ${l}` : ">")));
        prompt = null;
      } else prompt.push(absolutize(line, base));
      continue;
    }
    const promptOpen = PROMPT_OPEN.exec(line);
    if (promptOpen) {
      const title = attrs(promptOpen[1]).title;
      prompt = title ? [`**${title}**`, ""] : [];
      continue;
    }
    const diagram = DIAGRAM.exec(line);
    if (diagram) {
      const { src = "", alt = "", caption = "" } = attrs(diagram[1]);
      const url = diagramUrls.get(src);
      if (url) {
        out.push(`![${alt}](${url})`);
        if (caption) out.push("", `*${caption}*`);
      } else dropBlank = out.length > 0 && out[out.length - 1] === "";
      continue;
    }
    if (dropBlank && line === "") {
      dropBlank = false;
      continue;
    }
    dropBlank = false;
    out.push(absolutize(line, base));
  }
  if (prompt) out.push(...prompt.map((l) => (l ? `> ${l}` : ">")));
  return out.join("\n").trim();
}

export type MarkdownPost = {
  slug: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  summary: string | null;
  publishedAt: string | null;
  level: string | null;
  series: { title: string; order: number | null } | null;
  author: string | null;
  answers: string[];
  faq: Array<{ q: string; a: string }>;
  body: string; // already plain (see plainBody)
};

const yamlString = (value: string) => JSON.stringify(value);

export function buildPostMarkdown(base: string, post: MarkdownPost): string {
  const front = ["---", `title: ${yamlString(post.title)}`];
  if (post.description) front.push(`description: ${yamlString(post.description)}`);
  front.push(`url: ${base}/p/${post.slug}`);
  if (post.publishedAt) front.push(`published: ${post.publishedAt.slice(0, 10)}`);
  if (post.author) front.push(`author: ${yamlString(post.author)}`);
  if (post.level) front.push(`level: ${post.level}`);
  if (post.series) {
    front.push(`series: ${yamlString(post.series.title)}`);
    if (post.series.order !== null) front.push(`part: ${post.series.order}`);
  }
  front.push("---");

  const parts = [front.join("\n"), `# ${post.title}`];
  if (post.subtitle) parts.push(`*${post.subtitle}*`);
  if (post.summary) parts.push(`**Summary:** ${post.summary}`);
  if (post.answers.length) parts.push("**This post answers:**", post.answers.map((q) => `- ${q}`).join("\n"));
  parts.push("---", post.body);
  if (post.faq.length) parts.push("## FAQ", ...post.faq.map(({ q, a }) => `### ${q}\n\n${a}`));
  return `${parts.join("\n\n")}\n`;
}

export type LlmsSource = {
  siteTitle: string;
  description: string | null; // site.yml description
  publicationDescription: string | null; // site.yml hero.subheadline
  author: string | null;
  posts: Array<{ slug: string; title: string; description: string | null; series: string | null }>; // newest first
  series: Array<{ slug: string; title: string; blurb: string | null }>;
  pages: Array<{ slug: string; title: string; description: string | null }>;
};

const entry = (title: string, url: string, note: string | null) => `- [${title}](${url})${note ? `: ${note}` : ""}`;

export function buildLlmsTxt(base: string, site: LlmsSource): string {
  const summary = site.description ?? site.publicationDescription;
  const parts = [`# ${site.siteTitle}`];
  if (summary) parts.push(`> ${summary}`);
  if (site.publicationDescription && site.publicationDescription !== summary) parts.push(site.publicationDescription);

  const about = [site.author ? `Written by ${site.author}.` : null];
  if (site.posts.length) about.push("Each post below links to a plain Markdown version; the same address without .md is the web page.");
  const aboutLine = about.filter(Boolean).join(" ");
  if (aboutLine) parts.push(aboutLine);

  if (site.posts.length) {
    parts.push(
      "## Posts",
      site.posts
        .map((p) => {
          const note = [p.description, p.series ? `(series: ${p.series})` : null].filter(Boolean).join(" ");
          return entry(p.title, `${base}/p/${p.slug}.md`, note || null);
        })
        .join("\n"),
    );
  }
  if (site.series.length) parts.push("## Series", site.series.map((s) => entry(s.title, `${base}/series/${s.slug}`, s.blurb)).join("\n"));
  if (site.pages.length) parts.push("## Pages", site.pages.map((p) => entry(p.title, `${base}/${p.slug}`, p.description)).join("\n"));
  return `${parts.join("\n\n")}\n`;
}
