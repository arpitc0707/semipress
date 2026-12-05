import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The CLI ships TypeScript source; compile it as part of the Studio.
  transpilePackages: ["@semipress/cli"],
  // Native or heavy server-only packages the CLI uses: load them with Node, don't bundle.
  serverExternalPackages: ["playwright", "playwright-core", "sharp", "postgres"],
  webpack(config) {
    // The CLI's source uses NodeNext-style "./x.js" imports that point at .ts files.
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
