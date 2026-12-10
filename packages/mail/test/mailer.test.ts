import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MAIL_THEME, MailError, createMailer, type OutgoingEmail } from "../src/index.ts";

const site = { title: "T", url: "https://example.com", logoUrl: null, theme: DEFAULT_MAIL_THEME };
function fake() {
  const sent: OutgoingEmail[] = [];
  return { sent, transport: async (e: OutgoingEmail) => (sent.push(e), { id: "m_1" }) };
}

test("sends one wrapped email with a derived text version and the site's reply-to", async () => {
  const { sent, transport } = fake();
  const mailer = createMailer({ from: "T <hi@example.com>", replyTo: "me@example.com", site, transport });
  assert.equal(mailer.configured, true);
  const res = await mailer.sendMail({ to: "a@b.com", subject: "Welcome", html: "<p>Hello</p>", reason: "You joined." });
  assert.deepEqual(res, { id: "m_1" });
  assert.equal(sent[0].from, "T <hi@example.com>");
  assert.equal(sent[0].replyTo, "me@example.com");
  assert.match(sent[0].html, /<!DOCTYPE html>[\s\S]*<p>Hello<\/p>/);
  assert.equal(sent[0].text, "Hello\n\nYou joined.\n\nhttps://example.com");
});

test("a message's own text and reply-to win", async () => {
  const { sent, transport } = fake();
  const mailer = createMailer({ from: "hi@example.com", replyTo: "me@example.com", site, transport });
  await mailer.sendMail({ to: "a@b.com", subject: "S", html: "<p>x</p>", text: "custom", replyTo: "other@example.com" });
  assert.equal(sent[0].text, "custom\n\nhttps://example.com");
  assert.equal(sent[0].replyTo, "other@example.com");
});

test("not configured names what's missing", async () => {
  const mailer = createMailer({ from: null, replyTo: null, site, transport: null, missing: ["RESEND_API_KEY"] });
  assert.equal(mailer.configured, false);
  await assert.rejects(mailer.sendMail({ to: "a@b.com", subject: "S", html: "x" }), (err: MailError) => {
    assert.equal(err.name, "MailError");
    assert.equal(err.code, "not-configured");
    assert.match(err.message, /email\.from in site\.yml/);
    assert.match(err.message, /RESEND_API_KEY/);
    return true;
  });
});

test("invalid messages are refused before sending", async () => {
  const { sent, transport } = fake();
  const mailer = createMailer({ from: "hi@example.com", replyTo: null, site, transport });
  for (const m of [
    { to: "a@b.com, c@d.com", subject: "S", html: "x" },
    { to: "a@b.com;c@d.com", subject: "S", html: "x" },
    { to: "not-an-address", subject: "S", html: "x" },
    { to: "a@b.com", subject: " ", html: "x" },
    { to: "a@b.com", subject: "S", html: "" },
  ]) {
    await assert.rejects(mailer.sendMail(m), (err: MailError) => err.code === "invalid");
  }
  assert.equal(sent.length, 0);
});
