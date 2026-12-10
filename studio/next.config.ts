import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

// Installed extensions (extensions.json at the repo root) may ship TypeScript
// source, so Next compiles them like local code.
function extensionPackages(): string[] {
  try {
    const file = JSON.parse(fs.readFileSync(path.join(process.cwd(), "..", "extensions.json"), "utf8"));
    return (file.extensions ?? []).map((e: { package: string }) => e.package);
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  // No floating Next.js badge in the corner of the Studio.
  devIndicators: false,
  // Keep middleware redirects on the host the browser used (Next would rewrite 127.0.0.1 to localhost).
  skipMiddlewareUrlNormalize: true,
  // The Studio runs on Next's dev server, which by default keeps only the 5
  // most recently used routes compiled and disposes of the rest. Moving between
  // the Studio's many routes then recompiles them, and a request that lands
  // mid-recompile gets a bare 404. Keep every route compiled for the session.
  onDemandEntries: { maxInactiveAge: 24 * 60 * 60 * 1000, pagesBufferLength: 1000 },
  // The CLI ships TypeScript source; compile it as part of the Studio.
  transpilePackages: ["@semipress/cli", "@semipress/extension-api", ...extensionPackages()],
  // Native or heavy server-only packages the CLI uses: load them with Node, don't bundle.
  serverExternalPackages: ["playwright", "playwright-core", "sharp", "postgres", "fontkit"],
  webpack(config) {
    // The CLI's source uses NodeNext-style "./x.js" imports that point at .ts files.
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
