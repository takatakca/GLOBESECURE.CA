import test from "node:test";
import assert from "node:assert/strict";
import { navigationCopy } from "../lib/navigation-copy.mjs";
import { languages } from "../lib/service-catalog.mjs";

test("the French homepage keeps its default labels and the catalog has complete translations", () => {
  const french = navigationCopy();
  assert.equal(french, navigationCopy("fr"));
  assert.equal(french.menu, "Menu principal");
  assert.equal(french.quote, "Obtenir une soumission");
  assert.equal(french.home, "GlobeSecure, accueil");
  for (const lang of languages) {
    const labels = navigationCopy(lang);
    assert.deepEqual(Object.keys(labels).sort(), Object.keys(french).sort());
    for (const name of Object.keys(french)) {
      assert.equal(typeof labels[name], "string");
      assert.ok(labels[name].trim(), lang + " " + name);
    }
    assert.equal(new Set([labels.primary, labels.mobile, labels.footer]).size, 3);
    assert.equal(labels.home.includes(labels.french), false);
  }
});

test("mobile triggers and quote prompts reflect the selected service language", () => {
  const en = navigationCopy("en");
  assert.equal(en.home, "GlobeSecure, home");
  assert.equal(en.menu, "Main menu");
  assert.equal(en.quote, "Request a quote");
  assert.equal(en.french, "in French");
  const es = navigationCopy("es");
  assert.equal(es.home, "GlobeSecure, inicio");
  assert.equal(es.menu, "Menú principal");
  assert.equal(es.quote, "Pedir presupuesto");
  assert.equal(es.french, "en francés");
  for (const invalid of [null, ["fr"], "", "de", "EN", "constructor", "__proto__"]) {
    assert.throws(() => navigationCopy(invalid), /Unknown navigation language/);
  }
});
