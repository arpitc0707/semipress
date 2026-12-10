import fs from "node:fs/promises";
import path from "node:path";
import type { RegisteredExtension } from "@semipress/extension-api";
import { parseSiteYml } from "../sync/sync-site.js";
import { extensions as installedExtensions } from "../extensions.generated.js";
import { resolveEnabled } from "./runtime.js";
import { buildDirectiveRuntime, EMPTY_RUNTIME, type DirectiveRuntime } from "./directives.js";

/** For the Studio's preview and newsletter copy: best effort, never throws. */
export async function loadDirectiveRuntime(contentDir: string, installed: RegisteredExtension[] = installedExtensions): Promise<DirectiveRuntime> {
  try {
    const siteYml = path.join(contentDir, "site.yml");
    const site = parseSiteYml(await fs.readFile(siteYml, "utf8"), siteYml);
    return buildDirectiveRuntime(resolveEnabled(site, "site.yml", installed), installed, site.site_url ?? null);
  } catch {
    return installed.length ? buildDirectiveRuntime([], installed, null) : EMPTY_RUNTIME;
  }
}
