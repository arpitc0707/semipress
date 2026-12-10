// studio/lib/panel-sandbox.ts
// The sandbox a panel runs in, used both for its iframe and as a CSP header on
// its files, so opening a panel file directly never runs with the Studio's origin.

const EXTRAS = new Set(["downloads", "popups"]);

export function panelSandbox(allow: string[]): string {
  return ["allow-scripts", ...allow.filter((a) => EXTRAS.has(a)).map((a) => `allow-${a}`)].join(" ");
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

export function assetHeaders(file: string, allow: string[]): Record<string, string> {
  const dot = file.lastIndexOf(".");
  const ext = dot > file.lastIndexOf("/") ? file.slice(dot).toLowerCase() : "";
  return {
    "content-type": TYPES[ext] ?? "application/octet-stream",
    "x-content-type-options": "nosniff",
    "content-security-policy": `sandbox ${panelSandbox(allow)}`,
  };
}
