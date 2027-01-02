import assert from "node:assert/strict";
import test from "node:test";
import { documentCopy } from "../lib/document-copy.mjs";
import { catalog, languages, servicePath } from "../lib/service-catalog.mjs";

test("the first segment yields the document language and skip label on each catalogue route", () => {
  const labels = { fr: "Aller au contenu", en: "Skip to main content", es: "Saltar al contenido principal" };
  for (const lang of languages) {
    for (const service of [null, ...catalog(lang)]) {
      const path = servicePath(lang, service?.key);
      assert.deepEqual(documentCopy(path.split("/")[1]), { lang, skip: labels[lang] }, path);
    }
  }
});

test("switching back to an unprefixed page always restores French", () => {
  for (const segment of [null, "services", "soumission", "contact", "portail", "en-CA", "espace", "constructor"]) {
    assert.equal(documentCopy("es").lang, "es");
    assert.equal(documentCopy("en").lang, "en");
    assert.deepEqual(documentCopy(segment), { lang: "fr", skip: "Aller au contenu" });
  }
});
