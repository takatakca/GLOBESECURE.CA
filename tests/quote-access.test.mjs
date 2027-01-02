import test from "node:test";
import assert from "node:assert/strict";
import { assertQuoteAccess } from "../scripts/check-quote-access.mjs";

const path = "/soumission?service=alarmes";
const origin = '<aside aria-label="Service de référence" data-quote-origin="alarmes">' +
  '<strong>Réponse aux alarmes</strong><a href="/services/alarmes" hrefLang="fr" rel="noreferrer" ' +
  'aria-label="Revoir la fiche · Réponse aux alarmes">Revoir la fiche</a></aside>';
const office = '<a href="/confidentialite">Avis</a><a href="#coordonnees">Bureau</a><section id="coordonnees"></section>';
const consent = '<input type="checkbox" name="consent" required="" autocomplete="off"/>';
const form = '<a href="#demande">Formulaire</a><form id="demande" action="/api/contact">' +
  '<select name="service"><option selected="" value="alarmes">Réponse aux alarmes</option></select>' +
  consent + '</form>';

test("the quote form requires one unchecked consent checkbox with autocomplete off", () => {
  const check = body => assertQuoteAccess('<section data-intake="available">' + origin + '</section>' +
    office + body, path, "available", "alarmes");
  check(form);
  for (const invalid of [
    form.replace(consent, "") + consent, form.replace(consent, consent + consent),
    form.replace(consent, consent + '<select name="consent"></select>'),
    form.replace("checkbox", "hidden"), form.replace('required=""', ""),
    form.replace('autocomplete="off"', ""), form.replace('autocomplete="off"', 'autocomplete="on"'),
    form.replace("/>", " checked/>"), form.replace("/>", ' checked="false"/>')
  ]) assert.throws(() => check(invalid), assert.AssertionError);
});

for (const state of ["available", "unavailable"]) {
  test("the catalog return link is exact and independent of quote availability · " + state, () => {
    const page = block => '<section data-intake="' + state + '">' + block + '</section>' +
      office + (state === "available" ? form : "");
    const check = block => assertQuoteAccess(page(block), path, state, "alarmes");
    check(origin);
    for (const invalid of [
      "", origin + origin, '<script>' + origin + '</script>',
      origin.replace("/services/alarmes", "/services/alarmes?name=fixture"),
      origin.replace("/services/alarmes", "/services/sante"),
      origin.replace("Réponse aux alarmes", "Santé"),
      origin.replace("noreferrer", "alternate"), origin.replace('hrefLang="fr"', 'hrefLang="en"'),
    ]) assert.throws(() => check(invalid), assert.AssertionError);
  });
}

test("a repeated service cannot open a reference card or a form when unavailable", () => {
  const check = body => assertQuoteAccess('<section data-intake="unavailable">' + body + '</section>' + office,
    path + "&service=alarmes", "unavailable");
  check("");
  assert.throws(() => check(origin), assert.AssertionError);
  assert.throws(() => check(form), assert.AssertionError);
});
