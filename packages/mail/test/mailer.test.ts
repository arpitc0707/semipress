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

test("invalid inputs: non-string to, bad replyTo, header injection in subject, no raw address in errors", async () => {
  const { sent, transport } = fake();
  const mailer = createMailer({ from: "hi@example.com", replyTo: "me@example.com", site, transport });
  const base = { subject: "S", html: "<p>x</p>" };
  const code = async (m: object) => mailer.sendMail({ ...base, ...m } as never).then(() => "ok", (e) => (e as MailError).code);
  assert.equal(await code({ to: ["a@b.com"] }), "invalid");
  assert.equal(await code({ to: 5 }), "invalid");
  assert.equal(await code({ to: "a@b.com", replyTo: "not an address" }), "invalid");
  assert.equal(await code({ to: "a@b.com", subject: "Hi\r\nBcc: x@y.com" }), "invalid");
  assert.equal(await code({ to: "a@b.com", subject: "Hi\nthere" }), "invalid");
  const err = await mailer.sendMail({ ...base, to: "secret person@x" }).catch((e) => e as MailError);
  assert.doesNotMatch(err.message, /secret/);
  assert.equal(sent.length, 0);
});

test("an empty or blank replyTo falls back to the site's reply-to", async () => {
  const { sent, transport } = fake();
  const mailer = createMailer({ from: "hi@example.com", replyTo: "me@example.com", site, transport });
  await mailer.sendMail({ to: "a@b.com", subject: "S", html: "<p>x</p>", replyTo: "" });
  await mailer.sendMail({ to: "a@b.com", subject: "S", html: "<p>x</p>", replyTo: "  " });
  assert.equal(sent[0].replyTo, "me@example.com");
  assert.equal(sent[1].replyTo, "me@example.com");
});
