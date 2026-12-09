import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    // /p/<slug>.md is the post as plain Markdown. /p/[slug] owns that path, so
    // it's served by its own route, checked before the dynamic post page.
    return { beforeFiles: [{ source: "/p/:slug.md", destination: "/md/p/:slug" }], afterFiles: [], fallback: [] };
  },
};

export default nextConfig;
