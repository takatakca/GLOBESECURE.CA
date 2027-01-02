import test from "node:test";
import assert from "node:assert/strict";
import { catalog, languages, servicePath } from "../lib/service-catalog.mjs";
import { faqSchema, questionsFor } from "../lib/service-faq.mjs";

test("each service keeps its French key and has two distinct localized questions per language", () => {
  const keys = catalog("fr").map(service => service.slug);
  const translations = new Set();
  for (const lang of languages) {
    assert.deepEqual(catalog(lang).map(service => service.key), keys);
    for (const { key, slug } of catalog(lang)) {
      const entries = questionsFor(lang, key);
      assert.equal(entries.length, 2, slug);
      assert.notEqual(entries[0].question, entries[1].question, slug);
      for (const { question, answer } of entries) {
        assert.ok(typeof question === "string" && question.trim(), slug);
        assert.ok(typeof answer === "string" && answer.trim(), slug);
      }
      translations.add(JSON.stringify(entries.map(({ question, answer }) => [question, answer])));
      if (slug !== key) assert.deepEqual(questionsFor(lang, slug), []);
    }
  }
  assert.equal(translations.size, 18, "No page should reuse another page’s entire FAQ");
});

test("FAQPage reproduces the visible questions and answers in order at each canonical service URL", () => {
  const base = "https://example.test/";
  const pages = new Set();
  for (const lang of languages) {
    for (const service of catalog(lang)) {
      const schema = faqSchema(lang, service, base);
      assert.equal(schema["@context"], "https://schema.org");
      assert.equal(schema["@type"], "FAQPage");
      assert.equal(schema.inLanguage, lang);
      assert.equal(schema.url, new URL(servicePath(lang, service.key), base).href);
      pages.add(schema.url);
      const entries = questionsFor(lang, service.key);
      assert.equal(schema.mainEntity.length, entries.length);
      for (const [index, { question, answer }] of entries.entries()) {
        const entity = schema.mainEntity[index];
        assert.equal(entity["@type"], "Question");
        assert.equal(entity.name, question);
        assert.equal(entity.acceptedAnswer["@type"], "Answer");
        assert.equal(entity.acceptedAnswer.text, answer);
      }
    }
  }
  assert.equal(pages.size, 18);
});

test("FAQ copy avoids phone numbers, explicit guarantees and fixed response times", () => {
  const phone = /tel:|(?:\d[\s().+-]*){7,}/i;
  const promise = /nous garantissons|we guarantee|garantizamos|\d+\s*(?:minutes?|minutos?)\b/i;
  for (const lang of languages) {
    for (const { key } of catalog(lang)) {
      for (const { question, answer } of questionsFor(lang, key)) {
        for (const text of [question, answer]) {
          assert.doesNotMatch(text, phone, key);
          assert.doesNotMatch(text, promise, key);
        }
      }
    }
  }
});

test("unsupported language or service never falls back to unrelated questions", () => {
  const { key } = catalog("fr")[0];
  for (const unknown of ["unknown-example", "", "constructor", "__proto__", null, undefined, [key]]) {
    assert.deepEqual(questionsFor(unknown, key), []);
    assert.deepEqual(questionsFor("fr", unknown), []);
  }
});
