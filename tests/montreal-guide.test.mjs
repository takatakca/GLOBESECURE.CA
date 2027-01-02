import test from "node:test";
import assert from "node:assert/strict";
import { catalog, serviceContactPath, servicePath } from "../lib/service-catalog.mjs";
import { guidePath, guideEntries, guideMetadata, guideSitemap, guideSchema } from "../lib/montreal-guide.mjs";

const base = "https://example.invalid";
const languages = ["fr", "en", "es"];
const paths = { fr: "/montreal", en: "/en/montreal", es: "/es/montreal", "x-default": "/montreal" };

for (const lang of languages) {
  test(lang + " keeps catalog order and uses the French service code only on the quote link", () => {
    const entries = guideEntries(lang);
    assert.equal(entries.length, 6);
    for (const [i, service] of catalog(lang).entries()) {
      const { steps, ...links } = entries[i];
      assert.deepEqual(links, {
        key: service.key, number: service.number, title: service.label,
        href: servicePath(lang, service.key), quote: serviceContactPath(service.key),
      });
      assert.equal(links.quote, "/soumission?service=" + catalog("fr")[i].slug);
      assert.equal(new URL(links.href, base).search, "");
      assert.ok(Array.isArray(steps));
      assert.equal(steps.length, 3);
      for (const step of steps) {
        assert.ok(typeof step === "string" && step.trim(), service.key);
        assert.doesNotMatch(step, /(?:mailto:|tel:|https?:\/\/|\S+@\S+|\/soumission\?)/i);
      }
      assert.equal(new Set(steps.map(step => step.trim())).size, 3);
    }
  });

  test(lang + " publishes the same localized service titles and links in the structured guide", () => {
    assert.equal(guidePath(lang), paths[lang]);
    assert.deepEqual(guideMetadata(lang).alternates, { canonical: paths[lang], languages: paths });
    const schema = guideSchema(lang, base + "/");
    assert.equal(schema["@type"], "CollectionPage");
    assert.equal(schema.inLanguage, lang);
    assert.equal(schema.url, base + paths[lang]);
    assert.ok(typeof schema.name === "string" && schema.name.trim());
    const list = schema.mainEntity;
    assert.equal(list["@type"], "ItemList");
    assert.equal(list.numberOfItems, 6);
    assert.deepEqual(list.itemListElement, guideEntries(lang).map((entry, i) => ({
      "@type": "ListItem", position: i + 1, name: entry.title, url: base + entry.href,
    })));
  });
}

test("each service has separate guidance and detail pages in all three languages", () => {
  const guides = languages.map(lang => guideEntries(lang));
  for (const [i, service] of catalog("fr").entries()) {
    const versions = guides.map(entries => entries[i]);
    assert.equal(new Set(versions.map(entry => entry.href)).size, 3, service.key);
    assert.equal(new Set(versions.map(entry => entry.quote)).size, 1, service.key);
    assert.equal(new Set(versions.flatMap(entry => entry.steps)).size, 9, service.key);
  }
});

test("the three sitemap entries link to each other with French as the default", () => {
  const links = Object.fromEntries(Object.entries(paths).map(([lang, path]) => [lang, base + path]));
  for (const origin of [base, base + "/"]) {
    const records = guideSitemap(origin);
    assert.equal(records.length, 3);
    assert.deepEqual(new Set(records.map(record => record.url)), new Set(languages.map(lang => links[lang])));
    for (const record of records) assert.deepEqual(record.alternates.languages, links);
  }
});

test("guide helpers reject unsupported languages", () => {
  for (const lang of ["", "fr_CA", "EN", "de", "/es", "__proto__", "constructor", ["en"], null]) {
    for (const helper of [guidePath, guideEntries, guideMetadata]) assert.throws(() => helper(lang));
    assert.throws(() => guideSchema(lang, base));
  }
});
