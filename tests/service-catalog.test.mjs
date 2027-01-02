import test from "node:test";
import assert from "node:assert/strict";
import { validateContact } from "../lib/contact.mjs";
import {
  languages, catalog, serviceForSlug, servicePath, serviceContactPath, serviceNavigation,
  alternates, serviceSitemap, serviceSchema
} from "../lib/service-catalog.mjs";

const roots = { fr: "/services", en: "/en/services", es: "/es/servicios" };
const base = "https://example.test";

function pathsFor(key = null) {
  const paths = { ...roots };
  if (key !== null) {
    for (const lang of languages) {
      const translated = catalog(lang).find(service => service.key === key);
      paths[lang] += "/" + translated.slug;
    }
  }
  return { ...paths, "x-default": paths.fr };
}

test("each French service has one localized entry with the same number and image", () => {
  assert.deepEqual(languages, ["fr", "en", "es"]);
  const source = catalog("fr");
  const keys = new Set(source.map(service => service.slug));
  assert.equal(keys.size, 6);
  for (const lang of languages) {
    const entries = catalog(lang);
    assert.equal(entries.length, keys.size);
    assert.deepEqual(new Set(entries.map(service => service.key)), keys);
    assert.equal(new Set(entries.map(service => service.slug)).size, keys.size);
    for (const service of entries) {
      const original = source.find(entry => entry.slug === service.key);
      if (lang === "fr") assert.equal(service.slug, service.key);
      assert.ok(service.number != null);
      assert.equal(service.number, original.number);
      assert.equal(service.image, original.image);
      assert.ok(Array.isArray(service.points) && service.points.length > 0);
      for (const text of [service.slug, service.label, service.summary, service.detail, service.image, ...service.points]) {
        assert.ok(typeof text === "string" && text.trim(), service.key);
      }
      if (lang !== "fr") assert.notEqual(service.summary, original.summary);
      assert.deepEqual(serviceForSlug(lang, service.slug), service);
    }
    assert.equal(serviceForSlug(lang, "unknown-example-service"), undefined);
  }
});

test("localized quote links carry the original French service code accepted by contact intake", () => {
  assert.equal(serviceContactPath(), "/contact");
  assert.equal(serviceContactPath(null), "/contact");
  const entries = languages.flatMap(catalog);
  assert.equal(entries.length, 18);
  for (const service of entries) {
    const code = catalog("fr").find(item => item.number === service.number).slug;
    const path = serviceContactPath(service.key);
    assert.equal(path, "/soumission?service=" + code);
    const result = validateContact({
      name: "Formulaire test", email: "quote@example.test", message: "Demande de soumission fictive.",
      service: new URL(path, base).searchParams.get("service"), consent: true
    });
    assert.equal(result.ok, true, service.slug);
    assert.equal(result.data.service, code);
  }
  for (const key of ["", "autre", "event-security", "sante&x=1", ["sante"]]) {
    assert.throws(() => serviceContactPath(key));
  }
});

test("header and footer return to the current catalog and use only recognized quote keys", () => {
  assert.deepEqual(serviceNavigation(), { lang: "fr", index: "/services", quote: "/soumission" });
  for (const lang of languages) {
    assert.deepEqual(serviceNavigation(lang), { lang, index: roots[lang], quote: "/soumission" });
    for (const service of catalog(lang)) {
      const links = serviceNavigation(lang, service.key);
      assert.deepEqual(links, { lang, index: roots[lang], quote: "/soumission?service=" + service.key });
      assert.equal(links.quote, serviceContactPath(service.key));
    }
  }
  for (const key of ["", "event-security", "alarmes&name=discarded", ["sante"]]) {
    assert.throws(() => serviceNavigation("en", key));
  }
  for (const language of ["it", "/en/services", null, ["fr"]]) {
    assert.throws(() => serviceNavigation(language, "alarmes"));
  }
});

test("each language switch preserves service identity and uses the French fallback", () => {
  const paths = new Set();
  for (const key of [null, ...catalog("fr").map(service => service.key)]) {
    const expected = pathsFor(key);
    assert.deepEqual(key === null ? alternates() : alternates(key), expected);
    for (const lang of languages) {
      const path = key === null ? servicePath(lang) : servicePath(lang, key);
      assert.equal(path, expected[lang]);
      assert.ok(!paths.has(path), path);
      paths.add(path);
      if (key !== null) assert.equal(serviceForSlug(lang, path.split("/").at(-1))?.key, key);
    }
  }
  assert.equal(paths.size, 21);
});

test("the sitemap has 21 unique absolute URLs and reciprocal language links with either base spelling", () => {
  const expected = new Map();
  for (const key of [null, ...catalog("fr").map(service => service.key)]) {
    const links = Object.fromEntries(Object.entries(pathsFor(key)).map(([lang, path]) => [lang, base + path]));
    for (const lang of languages) expected.set(links[lang], links);
  }
  for (const origin of [base, base + "/"]) {
    const entries = serviceSitemap(origin);
    assert.equal(entries.length, 21);
    assert.deepEqual(new Set(entries.map(entry => entry.url)), new Set(expected.keys()));
    for (const entry of entries) assert.deepEqual(entry.alternates.languages, expected.get(entry.url));
  }
});

test("Service structured data uses the localized page, copy and absolute source image", () => {
  for (const lang of languages) {
    for (const service of catalog(lang)) {
      const schema = serviceSchema(lang, service, base + "/");
      assert.equal(schema["@type"], "Service");
      assert.equal(schema.url, base + roots[lang] + "/" + service.slug);
      assert.equal(schema.name, service.label);
      assert.ok([service.summary, service.detail].includes(schema.description));
      assert.ok(typeof schema.provider.name === "string" && schema.provider.name.trim());
      assert.equal(schema.image, new URL(service.image, base).href);
    }
  }
});
