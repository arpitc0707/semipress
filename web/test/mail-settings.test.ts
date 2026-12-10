import { test } from "node:test";
import assert from "node:assert/strict";
import { getMailSettingsWith, toMailSettings } from "../lib/mail-settings.ts";

const theme = { fonts: { heading: "Lora", body: "Inter" }, colors: { text: "#111111", background: "#eeeeee", accent: "#cc0000", muted: "#777777" } };
const row = { site_title: "Field Notes", site_url: "https://example.com//", logo_url: "https://x/l.png", email_from: "FN <hi@example.com>", email_reply_to: "r@example.com", theme_values: theme };

test("maps a row and strips trailing slashes", () => {
  const s = toMailSettings(row);
  assert.equal(s.siteUrl, "https://example.com");
  assert.equal(s.emailFrom, "FN <hi@example.com>");
  assert.equal(s.emailReplyTo, "r@example.com");
  assert.deepEqual(s.themeValues, theme);
});

test("blank strings become null, missing theme stays null", () => {
  const s = toMailSettings({ ...row, site_url: "", logo_url: "", email_from: "", email_reply_to: "", theme_values: null });
  assert.equal(s.siteUrl, null);
  assert.equal(s.logoUrl, null);
  assert.equal(s.emailFrom, null);
  assert.equal(s.emailReplyTo, null);
  assert.equal(s.themeValues, null);
});

function client(result: { data: unknown; error: { message: string } | null }) {
  return { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => result }) }) }) } as any;
}

test("a query error logs one line and returns null", async () => {
  const lines: unknown[][] = [];
  const orig = console.error;
  console.error = (...a: unknown[]) => void lines.push(a);
  try {
    const r = await getMailSettingsWith(client({ data: null, error: { message: "column site_setting.email_from does not exist" } }));
    assert.equal(r, null);
  } finally { console.error = orig; }
  assert.equal(lines.length, 1);
  assert.equal(lines[0][0], "Email settings unavailable (apply migration 0017_site_setting_email.sql?): column site_setting.email_from does not exist");
});

test("no row returns null; a row maps", async () => {
  assert.equal(await getMailSettingsWith(client({ data: null, error: null })), null);
  assert.equal((await getMailSettingsWith(client({ data: row, error: null })))?.siteTitle, "Field Notes");
});
