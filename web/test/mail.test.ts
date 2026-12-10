import { test } from "node:test";
import assert from "node:assert/strict";
import type { OutgoingEmail } from "@semipress/mail";
import { mailerFor } from "../lib/mail.ts";

const settings = {
  siteTitle: "Field Notes", siteUrl: "https://example.com", logoUrl: null,
  emailFrom: "Field Notes <hi@example.com>", emailReplyTo: null,
  themeValues: { fonts: { heading: "Lora", body: "Inter" }, colors: { text: "#111111", background: "#eeeeee", accent: "#cc0000", muted: "#777777" } },
} as any;

test("not configured without the key in production", () => {
  assert.equal(mailerFor(settings, { NODE_ENV: "production" }).configured, false);
});

test("not configured without email.from", () => {
  assert.equal(mailerFor({ ...settings, emailFrom: null }, { RESEND_API_KEY: "k" }).configured, false);
});

test("sends with the site's sender and theme", async () => {
  const sent: OutgoingEmail[] = [];
  const mail = mailerFor(settings, { RESEND_API_KEY: "k" }, async (e) => (sent.push(e), { id: "1" }));
  assert.equal(mail.configured, true);
  await mail.sendMail({ to: "a@b.com", subject: "S", html: "<p>x</p>" });
  assert.equal(sent[0].from, "Field Notes <hi@example.com>");
  assert.ok(sent[0].html.includes("#cc0000"));
});

test("a site synced before theme_values existed uses the default theme", async () => {
  const sent: OutgoingEmail[] = [];
  const mail = mailerFor({ ...settings, themeValues: null }, { RESEND_API_KEY: "k" }, async (e) => (sent.push(e), { id: "1" }));
  await mail.sendMail({ to: "a@b.com", subject: "S", html: "<p>x</p>" });
  assert.ok(sent[0].html.includes("#00576c"));
});
