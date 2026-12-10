import { defineExtension, settingsError } from "@semipress/extension-api";

export type HelloSettings = { greeting: string };

export default defineExtension<HelloSettings>({
  name: "Hello",
  description: "Example extension: a greeting directive, notes synced from files, an API route, a page and a Studio panel.",
  secrets: [{ name: "HELLO_API_KEY", required: true, description: "Any value. The example only checks that it is set." }],
  exampleSettings: "greeting: Hi",
  parseSettings(raw) {
    if (raw === undefined || raw === null) return { greeting: "Hello" };
    if (typeof raw !== "object" || Array.isArray(raw)) throw settingsError("settings", "expected a mapping");
    const greeting = (raw as Record<string, unknown>).greeting ?? "Hello";
    if (typeof greeting !== "string" || !greeting) throw settingsError("greeting", "expected a non-empty string");
    return { greeting };
  },
});
