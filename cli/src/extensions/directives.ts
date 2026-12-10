// cli/src/extensions/directives.ts
// Extension directives in posts and pages: site HTML at publish time, the
// newsletter fallback, warnings, and a fingerprint so a settings change
// re-renders the posts that use them. See the design's §6.
import { unified } from "unified";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import type { Root } from "mdast";
import type { DirectiveContext, DirectiveDef, DirectiveNode, RegisteredExtension } from "@semipress/extension-api";
import { ValidationError } from "../errors.js";
import { sha256 } from "../sync/shared.js";
import type { EnabledExtension } from "./runtime.js";

export type DirectiveRuntime = {
  enabled: Map<string, { id: string; def: DirectiveDef; settings: unknown }>;
  /** Directive name → id of the installed extension that isn't turned on. */
  disabled: Map<string, string>;
  siteUrl: string | null;
};

export const EMPTY_RUNTIME: DirectiveRuntime = { enabled: new Map(), disabled: new Map(), siteUrl: null };

export function buildDirectiveRuntime(enabled: EnabledExtension[], installed: RegisteredExtension[], siteUrl: string | null): DirectiveRuntime {
  const runtime: DirectiveRuntime = { enabled: new Map(), disabled: new Map(), siteUrl };
  for (const ext of installed) {
    const on = enabled.find((e) => e.id === ext.id);
    for (const [name, def] of Object.entries(ext.cli?.directives ?? {})) {
      if (on) runtime.enabled.set(name, { id: ext.id, def, settings: on.settings });
      else runtime.disabled.set(name, ext.id);
    }
  }
  return runtime;
}

const isDirective = (node: any) => node?.type === "leafDirective" || node?.type === "containerDirective";

function toNode(node: any): DirectiveNode {
  return {
    name: node.name,
    kind: node.type === "containerDirective" ? "container" : "leaf",
    attributes: Object.fromEntries(Object.entries(node.attributes ?? {}).map(([k, v]) => [k, String(v ?? "")])),
    children: node.children ?? [],
  };
}

function context(node: any, entry: { settings: unknown }, runtime: DirectiveRuntime): DirectiveContext {
  return {
    settings: entry.settings,
    siteUrl: runtime.siteUrl,
    renderChildren: () => {
      const hast = unified().use(remarkRehype, { allowDangerousHtml: true }).runSync({ type: "root", children: node.children ?? [] } as Root);
      return unified().use(rehypeStringify, { allowDangerousHtml: true }).stringify(hast as any);
    },
  };
}

// Runs one of an extension's callbacks; a throw becomes a ValidationError that
// names the extension, the directive and (when known) the file.
function run<T>(what: "html" | "email" | "check", node: any, entry: { id: string }, source: string | undefined, fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new ValidationError(`The extension "${entry.id}" failed on ::${node.name}${source ? ` in ${source}` : ""} (its ${what} step): ${message}`);
  }
}

/** The HTML for an extension directive; "" for a disabled one; null if no extension owns it. */
export function extensionHtml(node: any, runtime: DirectiveRuntime, source?: string): string | null {
  if (!isDirective(node)) return null;
  const entry = runtime.enabled.get(node.name);
  if (entry) return run("html", node, entry, source, () => entry.def.html(toNode(node), context(node, entry, runtime)));
  if (runtime.disabled.has(node.name)) return "";
  return null;
}

/** Markdown for the email, null to drop it, undefined if no extension owns it. */
export function extensionEmailMarkdown(node: any, runtime: DirectiveRuntime, source?: string): string | null | undefined {
  if (!isDirective(node)) return undefined;
  const entry = runtime.enabled.get(node.name);
  if (entry) return run("email", node, entry, source, () => entry.def.email(toNode(node), context(node, entry, runtime)));
  if (runtime.disabled.has(node.name)) return null;
  return undefined;
}

export function checkDirectives(tree: Root, runtime: DirectiveRuntime, source: string, warn: (message: string, source?: string) => void): void {
  visit(tree, (node: any) => {
    if (!isDirective(node)) return;
    const entry = runtime.enabled.get(node.name);
    if (entry) {
      const message = run("check", node, entry, source, () => entry.def.check?.(toNode(node), context(node, entry, runtime)));
      if (message) warn(message, source);
      return;
    }
    const id = runtime.disabled.get(node.name);
    if (id) warn(`::${node.name} needs the extension "${id}", which isn't turned on in site.yml, so it was left out.`, source);
  });
}

export function directiveFingerprint(tree: Root, runtime: DirectiveRuntime): string {
  const parts = new Set<string>();
  visit(tree, (node: any) => {
    if (!isDirective(node)) return;
    const entry = runtime.enabled.get(node.name);
    if (entry) parts.add(`${entry.id}:${sha256(JSON.stringify(entry.settings ?? null))}`);
    else if (runtime.disabled.has(node.name)) parts.add(`${runtime.disabled.get(node.name)}:off`);
  });
  return [...parts].sort().join(",");
}
