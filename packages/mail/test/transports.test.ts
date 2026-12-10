import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MailError, logTransport, resendTransport, transportFromEnv } from "../src/index.ts";

const email = { from: "T <hi@example.com>", to: "a@b.com", replyTo: "me@example.com", subject: "S", html: "<p>x</p>", text: "x" };

test("resendTransport posts the email to Resend with the key", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return Response.json({ id: "re_123" });
  }) as typeof fetch;
  const res = await resendTransport("re_key", fetchImpl)(email);
  assert.deepEqual(res, { id: "re_123" });
  assert.equal(seen!.url, "https://api.resend.com/emails");
  assert.equal(seen!.init.method, "POST");
  const headers = new Headers(seen!.init.headers);
  assert.equal(headers.get("authorization"), "Bearer re_key");
  assert.equal(headers.get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(String(seen!.init.body)), {
    from: "T <hi@example.com>", to: ["a@b.com"], reply_to: "me@example.com", subject: "S", html: "<p>x</p>", text: "x",
  });
  assert.ok(seen!.init.signal, "has a timeout signal");
});

test("a refusal from Resend is 'rejected' with its status and message", async () => {
  const fetchImpl = (async () => Response.json({ statusCode: 403, message: "The example.com domain is not verified." }, { status: 403 })) as unknown as typeof fetch;
  await assert.rejects(resendTransport("k", fetchImpl)(email), (err: MailError) => {
    assert.equal(err.code, "rejected");
    assert.equal(err.status, 403);
    assert.match(err.message, /not verified/);
    return true;
  });
});

test("a network failure is 'failed'", async () => {
  const fetchImpl = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
  await assert.rejects(resendTransport("k", fetchImpl)(email), (err: MailError) => err.code === "failed");
});

test("logTransport prints the headers and text and saves the HTML", async () => {
  const lines: string[] = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mail-test-"));
  const res = await logTransport((l) => lines.push(l), dir)(email);
  assert.match(res.id, /^log_/);
  const out = lines.join("\n");
  assert.match(out, /To: a@b\.com/);
  assert.match(out, /Subject: S/);
  const saved = out.match(/HTML saved to (\S+)/)![1];
  assert.equal(fs.readFileSync(saved, "utf8"), "<p>x</p>");
});

test("transportFromEnv picks resend, log, or nothing", () => {
  assert.ok(transportFromEnv({ RESEND_API_KEY: "k", NODE_ENV: "production" }).transport);
  assert.deepEqual(transportFromEnv({ NODE_ENV: "production" }).missing, ["RESEND_API_KEY"]);
  assert.equal(transportFromEnv({ NODE_ENV: "production" }).transport, null);
  const dev = transportFromEnv({ NODE_ENV: "development" });
  assert.ok(dev.transport);
  assert.deepEqual(dev.missing, []);
  const prodLog = transportFromEnv({ MAIL_TRANSPORT: "log", RESEND_API_KEY: "k", NODE_ENV: "production" });
  assert.equal(prodLog.transport, null);
  assert.deepEqual(prodLog.missing, ["MAIL_TRANSPORT=resend (log isn't allowed in production)"]);
  assert.ok(transportFromEnv({ MAIL_TRANSPORT: "log", RESEND_API_KEY: "k", NODE_ENV: "development" }).transport);
  assert.deepEqual(transportFromEnv({ MAIL_TRANSPORT: "resend", NODE_ENV: "development" }).missing, ["RESEND_API_KEY"]);
});
