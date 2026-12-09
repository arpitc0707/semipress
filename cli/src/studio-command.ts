// cli/src/studio-command.ts
// `semi studio`: checks the content folder and credentials, then starts the
// Studio's Next.js dev server on 127.0.0.1 with a fresh access token.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, UsageError, ValidationError } from "./errors.js";

export const STUDIO_HELP = `semi studio — open the local Studio to edit and publish posts

Usage:
  semi studio --content-dir <path> [--port <number>] [--no-open]

Options:
  --content-dir <path>   Required. Path to your content folder (the one holding site.yml and posts/).
  --port <number>        Port on 127.0.0.1 (default 4000).
  --no-open              Don't open the browser; just print the link.
  --help, -h             Show this help.

Example:
  semi studio --content-dir ~/my-publication`;

// Publishing needs all three; checked up front so the Studio never fails at the Publish button.
const PUBLISH_ENV = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_DB_URL"];

export function parseStudioFlags(args: string[]) {
  const value = (flag: string) => {
    const i = args.indexOf(flag);
    return i === -1 ? undefined : args[i + 1];
  };
  const portRaw = value("--port");
  const port = portRaw === undefined ? 4000 : Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new UsageError(`Invalid --port "${portRaw}": use a whole number from 1 to 65535`);
  }
  return {
    contentDir: value("--content-dir"),
    port,
    open: !args.includes("--no-open"),
    help: args.includes("--help") || args.includes("-h"),
  };
}

export async function checkStudioPrereqs(contentDir: string, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const abs = path.resolve(contentDir);
  const stat = await fs.stat(abs).catch(() => null);
  if (!stat?.isDirectory()) throw new ValidationError(`Content folder not found: ${abs}`);
  if (!(await fs.stat(path.join(abs, "site.yml")).catch(() => null))) {
    throw new ValidationError(`No site.yml in ${abs}. Is this your content folder?`);
  }
  const missing = PUBLISH_ENV.filter((name) => !env[name]);
  if (missing.length) {
    throw new ConfigError(
      `Missing required environment variable${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Add them to cli/.env (see cli/.env.example).`,
    );
  }
  return abs;
}

// STUDIO_FAKE_PUBLISH is a switch for the e2e suite only; a stray shell
// variable must never make Publish silently do nothing.
export function studioChildEnv(parent: NodeJS.ProcessEnv, contentDir: string, token: string): NodeJS.ProcessEnv {
  const { STUDIO_FAKE_PUBLISH: _fake, ...rest } = parent;
  return { ...rest, STUDIO_CONTENT_DIR: contentDir, STUDIO_TOKEN: token };
}

export function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

async function waitForServer(url: string, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(url, { redirect: "manual" });
      return; // any HTTP answer (even 403) means the server is up
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error(`The Studio didn't start within ${timeoutMs / 1000} seconds`);
}

function openBrowser(url: string): void {
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [url]]
    : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]]
    : ["xdg-open", [url]];
  spawn(cmd, args as string[], { stdio: "ignore", detached: true }).unref();
}

export async function runStudio(args: string[]): Promise<void> {
  const flags = parseStudioFlags(args);
  if (flags.help) {
    console.log(STUDIO_HELP);
    return;
  }
  if (!flags.contentDir) throw new UsageError("Missing required flag: --content-dir <path>");
  const contentDir = await checkStudioPrereqs(flags.contentDir);
  if (!(await portIsFree(flags.port))) {
    throw new UsageError(`Port ${flags.port} is already in use. Stop whatever is using it, or pass --port <number>.`);
  }

  const studioDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../studio");
  const nextBin = createRequire(path.join(studioDir, "package.json")).resolve("next/dist/bin/next");
  const token = randomBytes(24).toString("hex");
  const child = spawn(process.execPath, [nextBin, "dev", "-H", "127.0.0.1", "-p", String(flags.port)], {
    cwd: studioDir,
    stdio: ["ignore", "inherit", "inherit"],
    env: studioChildEnv(process.env, contentDir, token),
  });
  // Remember who asked the Studio to stop, so the exit line can say why.
  let stopSignal: NodeJS.Signals | null = null;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      stopSignal ??= signal;
      child.kill(signal);
    });
  }

  await waitForServer(`http://127.0.0.1:${flags.port}/`);
  const url = `http://127.0.0.1:${flags.port}/?token=${token}`;
  console.log(`\nSemipress Studio is running for ${contentDir}\nOpen: ${url}\nPress Ctrl+C to stop.\n`);
  if (flags.open) openBrowser(url);
  const exit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) =>
    child.on("exit", (code, signal) => resolve({ code, signal })),
  );
  console.log(`\n${new Date().toISOString()} ${studioExitReason(stopSignal, exit)}`);
  if (!stopSignal && exit.code !== 0) process.exitCode = exit.code ?? 1;
}

// One line saying why the Studio stopped: asked to (Ctrl+C is SIGINT; SIGTERM
// and SIGHUP come from another program or a closed terminal), or the Next.js
// server inside it exited on its own.
export function studioExitReason(
  stopSignal: NodeJS.Signals | null,
  exit: { code: number | null; signal: NodeJS.Signals | null },
): string {
  const how = exit.signal ? `signal ${exit.signal}` : `code ${exit.code}`;
  if (stopSignal === "SIGINT") return `Studio stopped: Ctrl+C (SIGINT). The server exited with ${how}.`;
  if (stopSignal) return `Studio stopped: it received ${stopSignal} from another program or a closed terminal. The server exited with ${how}.`;
  return `Studio stopped: the Next.js server exited on its own with ${how}.`;
}
