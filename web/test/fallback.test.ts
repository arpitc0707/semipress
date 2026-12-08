import { test } from "node:test";
import assert from "node:assert/strict";
import { fallbackTarget } from "../lib/fallback.ts";

const substack = { previousSiteUrl: "https://you.substack.com/", subscribeUrl: "https://you.substack.com/subscribe" };
const ghost = { previousSiteUrl: "https://blog.example.com", subscribeUrl: null };
const none = { previousSiteUrl: null, subscribeUrl: null };

test("an unknown address goes to the same address on the previous site", () => {
  assert.equal(fallbackTarget("/p/old-post", substack), "https://you.substack.com/p/old-post");
  assert.equal(fallbackTarget("/archive", substack), "https://you.substack.com/archive");
  assert.equal(fallbackTarget("/s/guides", substack), "https://you.substack.com/s/guides");
  assert.equal(fallbackTarget("/old-post", ghost), "https://blog.example.com/old-post");
  assert.equal(fallbackTarget("/2024/05/old-post", ghost), "https://blog.example.com/2024/05/old-post");
});

test("/subscribe goes to the subscribe URL, else the previous site's", () => {
  assert.equal(fallbackTarget("/subscribe", substack), "https://you.substack.com/subscribe");
  assert.equal(fallbackTarget("/subscribe", ghost), "https://blog.example.com/subscribe");
  assert.equal(fallbackTarget("/subscribe", { previousSiteUrl: null, subscribeUrl: "https://x.example/join" }), "https://x.example/join");
});

test("without a previous site, unknown addresses stay a 404", () => {
  assert.equal(fallbackTarget("/p/old-post", none), null);
  assert.equal(fallbackTarget("/archive", none), null);
  assert.equal(fallbackTarget("/subscribe", none), null);
});
