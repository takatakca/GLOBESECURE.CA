import test from "node:test";
import assert from "node:assert/strict";
import { servicePath } from "../lib/service-catalog.mjs";
import { assertServiceActions } from "../scripts/check-service-actions.mjs";

const labels = {
  fr: ["Demander une soumission", "Questions fréquentes", "Nous joindre", "Actions du service"],
  en: ["Request a quote (French)", "Frequently asked questions", "Contact us (French)", "Service actions"],
  es: ["Solicitar un presupuesto (en francés)", "Preguntas frecuentes", "Contáctenos (en francés)", "Acciones del servicio"]
};
const heading = '<nav aria-label="Langues"><a href="/services">Français</a></nav><h1>GlobeSecure</h1>';
const image = '<img alt="" src="/test.jpeg"/>';
const destination = "/soumission?service=chantiers";
function fixture(lang) {
  const [quote, faq, contact, name] = labels[lang];
  const link = '<a hrefLang="fr" href="' + destination + '">' + quote + ' <span aria-hidden="true">↗</span></a>';
  const shortcut = '<a href="#faq-title">' + faq + ' <span aria-hidden="true">↓</span></a>';
  const nav = '<nav aria-label="' + name + '" data-service-actions="true">' + link + shortcut + '</nav>';
  const target = '<h2 tabIndex="-1" id="faq-title">' + faq + '</h2>';
  const detail = heading + nav + image + target + link;
  const index = heading + image + '<a href="/contact" hreflang="fr">' + contact + '</a>';
  return { detail, index, link, shortcut, nav, target };
}
function check(main, lang, key) {
  assertServiceActions(main, servicePath(lang, key), lang, key);
}
function rejects(main, lang = "fr", key = "chantiers") {
  assert.throws(() => check(main, lang, key), { code: "ERR_ASSERTION" });
}

for (const lang of Object.keys(labels)) {
  test(lang + " details use localized quote and FAQ labels with the original French service key", () => {
    const { detail, target, link } = fixture(lang);
    const [quote, faq] = labels[lang];
    check(detail, lang, "chantiers");
    check(detail.replaceAll(/<span aria-hidden="true">.<\/span>/g, ""), lang, "chantiers");
    rejects(detail.replace(quote, "Wrong quote"), lang);
    rejects(detail.replace(target + link, target + link.replace(quote, "Wrong closing quote")), lang);
    rejects(detail.replace(faq, "Wrong shortcut"), lang);
    rejects(detail.replace(target, target.replace(faq, "Wrong heading")), lang);
  });

  test(lang + " index keeps only the French contact destination", () => {
    const { index, shortcut, link } = fixture(lang);
    check(index, lang, null);
    for (const invalid of [heading, index + link, index + shortcut, index.replace("/contact", destination),
      index.replace('hreflang="fr"', 'hreflang="es"'), index + '<a href="/contact" hreflang="fr">Contact</a>',
      index + '<nav data-service-actions="true" aria-label="Actions"></nav>']) rejects(invalid, lang, null);
  });
}

test("one labelled action menu follows the main heading and precedes the first image", () => {
  const { detail, nav, link, shortcut, target } = fixture("fr");
  for (const invalid of [
    detail.replace(nav, link + shortcut), detail.replace(nav, nav + nav),
    detail.replace('aria-label="Actions du service"', ""),
    nav + heading + image + target + link, heading + image + nav + target + link,
    detail.replace(link + shortcut, shortcut + link), detail.replace(shortcut, shortcut + shortcut),
    detail.replace(shortcut, '<a href="#missing">Questions fréquentes</a>')
  ]) rejects(invalid);
});

test("both quote destinations and their language must agree with the displayed service", () => {
  const { detail, link, target } = fixture("fr");
  for (const invalid of [
    detail.replace(link, ""), detail.slice(0, -link.length), detail + link,
    detail.replace(destination, "/soumission"), detail.replaceAll(destination, "/soumission?service=alarmes"),
    detail.replace(destination, destination + "&amp;service=autre"), detail.replace('hrefLang="fr"', ""),
    detail.replace(target + link, link + target),
    detail.replace(target + link, target + link.replace(destination, "/contact")),
    detail.replace(target + link, target + link.replace('hrefLang="fr"', 'hrefLang="en"'))
  ]) rejects(invalid);
});

test("the FAQ shortcut resolves to exactly one focusable heading later in the page", () => {
  const { detail, nav, target } = fixture("fr");
  for (const invalid of [
    detail.replace(target, ""), detail + target, detail + '<div id="faq-title"></div>',
    detail.replace('tabIndex="-1"', ""), detail.replace('tabIndex="-1"', 'tabIndex="0"'),
    detail.replaceAll("h2", "div"), detail.replace(target, "").replace(nav, target + nav)
  ]) rejects(invalid);
});
