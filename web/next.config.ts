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
  transpilePackages: ["@semipress/extension-api", "@semipress/mail", ...extensionPackages()],
  async rewrites() {
    // /p/<slug>.md is the post as plain Markdown. /p/[slug] owns that path, so
    // it's served by its own route, checked before the dynamic post page.
    return { beforeFiles: [{ source: "/p/:slug.md", destination: "/md/p/:slug" }], afterFiles: [], fallback: [] };
  },
  webpack(config) {
    // Extension sources may use NodeNext-style "./x.js" imports that point at .ts files.
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
