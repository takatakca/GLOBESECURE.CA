import test from "node:test";
import assert from "node:assert/strict";
import { homePath, homeMetadata, homeSitemap, homeCopy } from "../lib/home.mjs";

const paths = { fr: "/", en: "/en", es: "/es", "x-default": "/" };
const locales = { fr: "fr_CA", en: "en_CA", es: "es_CA" };
const languages = Object.keys(locales);
const nonblank = value => typeof value === "string" && value.trim().length > 0;

test("each homepage is canonical in its own language with reciprocal French, English and Spanish links", () => {
  const descriptions = new Set();
  for (const lang of languages) {
    const meta = homeMetadata(lang);
    assert.equal(homePath(lang), paths[lang]);
    assert.deepEqual(meta.alternates, { canonical: paths[lang], languages: paths });
    assert.ok(nonblank(typeof meta.title === "string" ? meta.title : meta.title.absolute));
    assert.ok(nonblank(meta.description));
    descriptions.add(meta.description);
    assert.equal(meta.openGraph.url, paths[lang]);
    assert.equal(meta.openGraph.locale, locales[lang]);
    assert.deepEqual([...meta.openGraph.alternateLocale].sort(),
      languages.filter(other => other !== lang).map(other => locales[other]).sort());
  }
  assert.equal(descriptions.size, languages.length);
});

test("the sitemap lists three distinct homepages with absolute alternates and French as the default", () => {
  const base = "https://example.invalid";
  const links = Object.fromEntries(Object.entries(paths).map(([key, path]) => [key, base + path]));
  for (const origin of [base, base + "/"]) {
    const records = homeSitemap(origin);
    assert.equal(records.length, 3);
    assert.deepEqual(new Set(records.map(record => record.url)), new Set(languages.map(lang => links[lang])));
    for (const record of records) {
      assert.equal(record.priority, 1);
      assert.equal(record.changeFrequency, "monthly");
      assert.deepEqual(record.alternates, { languages: links });
    }
  }
});

test("homepage image descriptions, language labels, values and reasons are complete in each language", () => {
  const copies = languages.map(lang => homeCopy(lang));
  for (const key of ["heroAlt", "aboutAlt", "language"]) {
    assert.ok(copies.every(copy => nonblank(copy[key])), key);
    assert.equal(new Set(copies.map(copy => copy[key])).size, languages.length, key);
  }
  for (const [key, count] of [["values", 4], ["reasons", 6]]) {
    for (const copy of copies) {
      assert.ok(Array.isArray(copy[key]));
      assert.equal(copy[key].length, count);
      for (const pair of copy[key]) {
        assert.ok(Array.isArray(pair) && pair.length === 2 && pair.every(nonblank), key);
      }
      assert.equal(new Set(copy[key].map(([title]) => title)).size, count);
    }
    assert.notDeepEqual(copies[1][key], copies[0][key]);
    assert.notDeepEqual(copies[2][key], copies[0][key]);
  }
});

test("home helpers reject unrecognized locales", () => {
  for (const lang of ["", "en_CA", "ES", "it", "/en", "__proto__", "constructor", ["fr"], null]) {
    for (const helper of [homePath, homeMetadata, homeCopy]) assert.throws(() => helper(lang));
  }
});
