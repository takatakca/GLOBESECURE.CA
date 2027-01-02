import assert from "node:assert/strict";
import { anchors, attrs, text } from "./smoke-markup.mjs";

const labels = {
  fr: ["Demander une soumission", "Questions fréquentes", "Nous joindre"],
  en: ["Request a quote (French)", "Frequently asked questions", "Contact us (French)"],
  es: ["Solicitar un presupuesto (en francés)", "Preguntas frecuentes", "Contáctenos (en francés)"]
};

function linkText(link) {
  return text(link.body.replace(/<span\b[^>]*\saria-hidden=["']true["'][^>]*>[^<]*<\/span>/gi, ""));
}

// Inspect only server-rendered main content. The site's header, menu and
// footer have their own navigation checks and cannot satisfy these assertions.
export function assertServiceActions(main, path, lang, serviceKey) {
  const markup = main.replace(/<!--[\s\S]*?-->/g, "");
  const [quote, faq, contact] = labels[lang];
  const links = anchors(markup);
  const contacts = links.filter(link => /^\/(?:soumission|contact)(?:[?#]|$)/.test(link.href));
  const menus = Array.from(markup.matchAll(/(<nav\b[^>]*>)([\s\S]*?)<\/nav>/gi))
    .filter(match => attrs(match[1])["data-service-actions"] === "true");
  const destination = serviceKey ? "/soumission?service=" + serviceKey : "/contact";
  assert.equal(contacts.length, serviceKey ? 2 : 1, path + " contact link count");
  for (const link of contacts) {
    assert.equal(link.href, destination, path + " incorrect destination");
    assert.equal(link.hreflang, "fr", path + " destination language");
    assert.equal(linkText(link), serviceKey ? quote : contact, path + " localized contact label");
  }
  assert.equal(menus.length, serviceKey ? 1 : 0, path + " service action navigation");
  assert.equal(links.filter(link => link.href === "#faq-title").length, serviceKey ? 1 : 0, path + " FAQ links");
  if (!serviceKey) return;

  const [menu] = menus;
  const heading = markup.search(/<\/h1>/i);
  const image = markup.search(/<img\b/i);
  assert.ok(heading >= 0 && menu.index > heading && menu.index + menu[0].length <= image,
    path + " actions must follow the heading and precede the service image");
  assert.ok(attrs(menu[1])["aria-label"]?.trim(), path + " missing navigation name");
  assert.deepEqual(anchors(menu[2]).map(link => [link.href, linkText(link)]),
    [[destination, quote], ["#faq-title", faq]], path + " service actions");

  const ids = (markup.match(/<[a-z][^>]*>/gi) || []).filter(tag => attrs(tag).id === "faq-title");
  assert.equal(ids.length, 1, path + " unique FAQ target");
  const target = Array.from(markup.matchAll(/(<h2\b[^>]*>)([\s\S]*?)<\/h2>/gi))
    .find(match => attrs(match[1]).id === "faq-title");
  assert.ok(target && target.index > menu.index, path + " missing FAQ heading after the actions");
  assert.equal(attrs(target[1]).tabindex, "-1", path + " FAQ focus");
  assert.equal(text(target[2]), faq, path + " FAQ heading");
  const after = markup.slice(target.index + target[0].length);
  assert.ok(anchors(after).some(link => link.href === destination), path + " closing quote link");
}
