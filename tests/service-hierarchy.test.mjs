import test from "node:test";
import assert from "node:assert/strict";
import { catalog, languages, servicePath, serviceSchema } from "../lib/service-catalog.mjs";
import { catalogCollection, catalogTitle, catalogTrail, inlineSchema } from "../lib/service-hierarchy.mjs";

const base = "https://example.invalid";
const expected = {
  fr: ["Accueil", "Nos services de sécurité", "Fil d’Ariane"],
  en: ["Home", "Our security services", "Breadcrumbs"],
  es: ["Inicio", "Nuestros servicios de seguridad", "Ruta de navegación"],
};

for (const lang of languages) {
  const [home, title, label] = expected[lang];
  test(lang + " links the home, local index and correct service in the visible order", () => {
    assert.equal(catalogTitle(lang), title);
    for (const service of [null, ...catalog(lang)]) {
      const trail = catalogTrail(lang, service?.key, base + "/");
      const steps = [
        { name: home, href: lang === "fr" ? "/" : "/" + lang, lang },
        { name: title, href: servicePath(lang), lang },
      ];
      if (service) steps.push({ name: service.label, href: servicePath(lang, service.key), lang });
      assert.equal(trail.label, label);
      assert.deepEqual(trail.steps, steps);
      assert.equal(trail.schema["@type"], "BreadcrumbList");
      assert.deepEqual(trail.schema.itemListElement, steps.map((step, i) => ({
        "@type": "ListItem", name: step.name, position: i + 1, item: base + step.href,
      })));
    }
  });

  test(lang + " presents each of the six existing services once with its own page and original image", () => {
    const collection = catalogCollection(lang, base);
    assert.equal(collection["@type"], "CollectionPage");
    assert.equal(collection.name, title);
    assert.equal(collection.url, base + servicePath(lang));
    assert.equal(collection.inLanguage, lang);
    const list = collection.mainEntity;
    assert.equal(list["@type"], "ItemList");
    assert.equal(list.numberOfItems, 6);
    assert.equal(list.itemListElement.length, 6);
    assert.equal(new Set(list.itemListElement.map(entry => entry.item.url)).size, 6);
    for (const [i, service] of catalog(lang).entries()) {
      const { name, url, image, description } = serviceSchema(lang, service, base);
      assert.deepEqual(list.itemListElement[i], {
        "@type": "ListItem", position: i + 1, item: { "@type": "Service", name, url, image, description },
      });
    }
  });
}

test("catalog metadata never turns an invalid locale or service into an index", () => {
  for (const lang of ["de", "", "__proto__", ["en"], null]) {
    assert.throws(() => catalogCollection(lang, base));
    assert.throws(() => catalogTitle(lang));
    assert.throws(() => catalogTrail(lang, null, base));
  }
  for (const key of ["", "missing", "../", ["alarmes"]]) assert.throws(() => catalogTrail("fr", key, base));
});

test("JSON-LD round trips accented text, quotes and literal closing tags", () => {
  const data = { name: 'Sécurité "A & B" </script><section>' };
  const encoded = inlineSchema(data);
  assert.ok(!encoded.includes("<"));
  assert.deepEqual(JSON.parse(encoded), data);
});
