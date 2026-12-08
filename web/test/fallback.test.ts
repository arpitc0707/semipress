import { test } from "node:test";
import assert from "node:assert/strict";
import { fallbackTarget } from "../lib/fallback.ts";

const substack = { previousSiteUrl: "https://you.substack.com/", subscribeUrl: "https://you.substack.com/subscribe" };
const none = { previousSiteUrl: null, subscribeUrl: null };

test("an unknown post goes to the same post on the previous site", () => {
  assert.equal(fallbackTarget("/p/old-post", substack), "https://you.substack.com/p/old-post");
  assert.equal(fallbackTarget("/p/old-post", none), null);
});

test("/subscribe goes to the subscribe URL, else the previous site's", () => {
  assert.equal(fallbackTarget("/subscribe", substack), "https://you.substack.com/subscribe");
  assert.equal(
    fallbackTarget("/subscribe", { previousSiteUrl: "https://you.substack.com", subscribeUrl: null }),
    "https://you.substack.com/subscribe",
  );
  assert.equal(fallbackTarget("/subscribe", none), null);
});

test("/archive and /s/<section> go to the previous site, else home", () => {
  assert.equal(fallbackTarget("/archive", substack), "https://you.substack.com/archive");
  assert.equal(fallbackTarget("/s/guides", substack), "https://you.substack.com/s/guides");
  assert.equal(fallbackTarget("/archive", none), "/");
  assert.equal(fallbackTarget("/s/guides", none), "/");
});

test("any other unknown address stays a 404", () => {
  assert.equal(fallbackTarget("/about-me", substack), null);
  assert.equal(fallbackTarget("/p/a/b", substack), null);
  assert.equal(fallbackTarget("/s", substack), null);
});
