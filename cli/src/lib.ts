// cli/src/lib.ts
// The CLI's public API for other workspaces (the Studio). Import from
// "@semipress/cli/lib", never from deep paths.
export { getSchema, type ContentSchema, type FrontmatterField } from "./schema.js";
export { walkContent } from "./walk-content.js";
export { parseFrontmatter } from "./content/frontmatter.js";
export { parseBody } from "./content/parse-markdown.js";
export { renderHtml } from "./content/render-html.js";
export { listDiagrams, renderEmailHtml, type EmailDiagram, type EmailOptions } from "./content/render-email.js";
export { measureHtmlCanvas, renderDiagramToPng } from "./diagrams/render-diagram.js";
export { getWatermark, isSiteUrl, parseSiteYml, resolveSiteImages } from "./sync/sync-site.js";
export { validatePage } from "./sync/sync-page.js";
export { validateSeries } from "./sync/sync-series.js";
export { RESERVED_SLUGS, assertValidSlug, type SyncAction } from "./sync/shared.js";
export { publishContent, summarize, type PublishItem, type PublishWarning, type PublishKind, type PublishResult, type PublishSummary } from "./publish.js";
export { classifyError, type ErrorType } from "./errors.js";
export {
  COLOR_KEYS,
  DEFAULT_COLORS,
  DEFAULT_FONT_NAMES,
  FONT_ROLES,
  FONT_TYPES,
  contrastRatio,
  readFontFile,
  resolveThemeFonts,
  themeCss,
  validateTheme,
  type ColorKey,
  type FontFace,
  type FontRole,
  type ResolvedFontFile,
  type Theme,
  type ThemeFont,
} from "./theme.js";
export { resolveEnabled, listFolderFiles, CORE_FOLDERS, type EnabledExtension } from "./extensions/runtime.js";
export { buildDirectiveRuntime, EMPTY_RUNTIME, type DirectiveRuntime } from "./extensions/directives.js";
export { loadDirectiveRuntime } from "./extensions/load-runtime.js";
export { collectLocalImages, loadPostImages, postImageUrl, rewriteImageMarkdown, rewriteImageUrls, type PostImage } from "./content/post-images.js";
