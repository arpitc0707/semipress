// cli/test/schema.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { getSchema, formatSchemaHuman } from "../src/schema.ts";

test("lists the reserved slugs enforced by the sync", () => {
  const schema = getSchema();
  assert.deepEqual(schema.reservedSlugs, ["p", "series", "topics", "feed", "api", "go", "ext"]);
});

test("describes the post frontmatter fields the CLI actually persists", () => {
  const schema = getSchema();
  const names = schema.post.frontmatter.map((f) => f.name);
  assert.ok(names.includes("slug"));
  assert.ok(names.includes("series_order"));

  const slugField = schema.post.frontmatter.find((f) => f.name === "slug");
  assert.equal(slugField?.required, true);
});

test("flags author and topics as accepted in frontmatter but not yet persisted", () => {
  const schema = getSchema();
  const author = schema.post.frontmatter.find((f) => f.name === "author");
  const topics = schema.post.frontmatter.find((f) => f.name === "topics");
  assert.match(author?.notes ?? "", /not.*persist/i);
  assert.match(topics?.notes ?? "", /not.*persist/i);
});

test("describes the diagram and prompt directives", () => {
  const schema = getSchema();
  const names = schema.post.directives.map((d) => d.name).sort();
  assert.deepEqual(names, ["diagram", "prompt"]);
});

test("describes page and series fields", () => {
  const schema = getSchema();
  assert.ok(schema.page.frontmatter.some((f) => f.name === "slug"));
  assert.ok(schema.series.fields.some((f) => f.name === "blurb"));
});

test("formats the schema as readable text mentioning reserved slugs", () => {
  const text = formatSchemaHuman(getSchema());
  assert.match(text, /reserved/i);
  assert.match(text, /diagrams\/<topic>\/<file>/);
});

test("every post field has a label and a description", () => {
  for (const field of getSchema().post.frontmatter) {
    assert.ok(field.label, `${field.name} has no label`);
    assert.ok(field.description, `${field.name} has no description`);
  }
});

test("answers is explained as questions the post answers", () => {
  const answers = getSchema().post.frontmatter.find((f) => f.name === "answers");
  assert.equal(answers?.label, "Questions it answers");
  assert.match(formatSchemaHuman(getSchema()), /Questions this post answers, worded the way a reader would ask them/);
});

test("boolean fields with a default declare it, so forms can show it when the field is absent", () => {
  const fields = getSchema().post.frontmatter;
  assert.equal(fields.find((f) => f.name === "comments")?.default, true);
  assert.equal(fields.find((f) => f.name === "email")?.default, false);
});
