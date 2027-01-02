import { anchors, attrs, decode, text } from "./smoke-markup.mjs";
import { assertServiceActions } from "./check-service-actions.mjs";
import { assertNotFound } from "./check-not-found.mjs";
import assert from "node:assert/strict";
import { alternates, catalog, languages, servicePath } from "../lib/service-catalog.mjs";
import { navigationCopy } from "../lib/navigation-copy.mjs";
import { homeCopy, homePath } from "../lib/home.mjs";
import { officeIdentity, officeSchema } from "../lib/office.mjs";
import { coverageCopy } from "../lib/coverage-copy.mjs";
import { quotePlan, quoteHelp } from "../lib/quote-plan.mjs";
import { quoteDraft } from "../lib/quote-draft.mjs";
import { comparisonCopy, comparisonOptions } from "../lib/service-comparison.mjs";
import { guideCopy, guideEntries, guidePath, guideSchema } from "../lib/montreal-guide.mjs";
import { guideFaqSchema, guideFaqTitle } from "../lib/guide-faq.mjs";
const base = (process.env.BASE_URL || "http://127.0.0.1:3077").replace(/\/$/, "");
const expected = process.env.EXPECTED_SHA;
async function fetchChecked(path, status = 200, options = {}) {
  const response = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(8000), ...options });
  assert.equal(response.status, status, path + ": wrong status");
  console.log(status + " " + path);
  return response;
}
function withoutScripts(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}
function mainContent(markup) {
  return markup.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || "";
}
function structuredData(html) {
  return Array.from(html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi),
    match => JSON.parse(match[1]));
}
function checkOffice(data, main, canonical, hours) {
  const offices = data.filter(item => item["@type"] === "LocalBusiness");
  assert.deepEqual(offices, [officeSchema(canonical.origin)], canonical.pathname + " office");
  const { streetAddress, addressLocality } = offices[0].address;
  const visible = text(main);
  assert.ok(visible.includes(streetAddress + ", " + addressLocality), canonical.pathname + " visible office");
  assert.ok(visible.includes(hours), canonical.pathname + " visible hours");
}
function checkSkipLink(markup, path, lang) {
  const labels = { fr: "Aller au contenu", en: "Skip to main content", es: "Saltar al contenido principal" };
  assert.equal(attrs(markup.match(/<html\b[^>]*>/i)?.[0]).lang, lang, path + " document language");
  const links = anchors(markup);
  const skip = links.filter(link => link.class?.split(/\s+/).includes("skip-link"));
  assert.equal(skip.length, 1, path + " unique skip link");
  assert.equal(links.filter(link => link.href === "#contenu").length, 1, path + " unique skip destination");
  assert.equal(links[0], skip[0], path + " first link");
  assert.equal(skip[0].href, "#contenu", path + " skip destination");
  assert.equal(skip[0].text, labels[lang], path + " skip label");
  assert.ok(markup.search(/<a\b/i) < markup.search(/<header\b/i), path + " skip link before header");
  const main = attrs(markup.match(/<main\b[^>]*>/i)?.[0]);
  assert.equal(main.id, "contenu", path + " main target");
  assert.equal(markup.match(/\sid\s*=\s*["']contenu["']/gi)?.length, 1, path + " unique main target");
  return main;
}
function checkImages(main, path, services) {
  const hero = "/original-site/globe2.jpeg";
  const originals = new Map(services.map(item => [item.image, ""]));
  assert.equal(originals.size, services.length, path + " distinct service images");
  const homeLang = languages.find(lang => homePath(lang) === path);
  if (homeLang) {
    originals.set(hero, homeCopy(homeLang).heroAlt);
    originals.set("/original-site/globe1.jpeg", homeCopy(homeLang).aboutAlt);
  }
  const images = main.match(/<img\b[^>]*>/gi) || [];
  let mobileHero;
  assert.equal(images.length, originals.size, path + " main images");
  function optimized(src) {
    const url = new URL(src, base);
    assert.equal(url.origin, new URL(base).origin, path + " image origin");
    assert.equal(url.pathname, "/_next/image", path + " image optimizer");
    return url.searchParams;
  }
  for (const tag of images) {
    const image = attrs(tag);
    const original = optimized(image.src).get("url");
    const where = path + " image " + original;
    assert.ok(originals.has(original), where + " unexpected or repeated source");
    assert.equal(image.alt, originals.get(original), where + " alt");
    originals.delete(original);
    assert.equal(image.loading, original === hero ? "eager" : "lazy", where + " loading");
    if (original === hero) assert.equal(image.fetchpriority, "high", where + " priority");
    assert.match(image.sizes || "", /\dvw\b|\((?:min|max)-width\s*:/i, where + " responsive sizes");
    const widths = new Set();
    for (const candidate of (image.srcset || "").split(",")) {
      const match = candidate.trim().match(/^(\S+)\s+([1-9]\d*)w$/);
      assert.ok(match, where + " missing width descriptor");
      const params = optimized(match[1]);
      assert.equal(params.get("url"), original, where + " srcset source");
      assert.equal(params.get("w"), match[2], where + " srcset width");
      if (original === hero && !mobileHero && Number(match[2]) >= 320 && Number(match[2]) <= 750) {
        mobileHero = "/_next/image?" + params.toString();
      }
      widths.add(match[2]);
    }
    assert.ok(widths.size > 1, where + " responsive candidates");
  }
  if (homeLang) assert.ok(mobileHero, "Missing mobile hero candidate");
  return mobileHero;
}
function checkNavigation(markup, path, lang, service = null) {
  const copy = navigationCopy(lang);
  const header = markup.match(/<header\b[^>]*>[\s\S]*?<\/header>/i)?.[0] || "";
  const mobile = header.match(/<details\b[^>]*>[\s\S]*?<\/details>/i)?.[0] || "";
  const footer = markup.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/i)?.[0] || "";
  assert.equal(attrs(header.match(/<header\b[^>]*>/i)?.[0]).lang, lang, path + " header language");
  assert.equal(attrs(footer.match(/<footer\b[^>]*>/i)?.[0]).lang, lang, path + " footer language");
  assert.equal(attrs(mobile.match(/<summary\b[^>]*>/i)?.[0])["aria-label"], copy.menu, path + " native menu trigger");
  const footerText = text(footer);
  for (const key of ["summary", "office", "rights"]) {
    assert.ok(footerText.includes(copy[key]), path + " footer " + key);
  }
  const quote = service ? "/soumission?service=" + service.key : "/soumission";
  const index = servicePath(lang);
  const home = homePath(lang);
  for (const [region, html, label] of [
    ["mobile", mobile, copy.mobile], ["desktop", header.replace(mobile, ""), copy.primary], ["footer", footer, copy.footer]
  ]) {
    const where = path + " " + region;
    assert.equal(attrs(html.match(/<nav\b[^>]*>/i)?.[0])["aria-label"], label, where + " navigation label");
    const destinations = {
      [index]: region === "footer" ? copy.allServices : copy.services,
      [quote]: region === "desktop" ? copy.quote : copy.shortQuote,
      "/carrieres": copy.careers, "/contact": copy.contact, "/portail": copy.portals,
      ...(region === "mobile" ? {} : { [home]: copy.home }),
      ...(region === "footer" ? { "/confidentialite": copy.privacy } :
        { [home + "#apropos"]: copy.about, [home + "#valeurs"]: copy.values })
    };
    const links = anchors(html);
    assert.deepEqual(links.map(link => link.href).sort(), Object.keys(destinations).sort(), where + " destinations");
    for (const link of links) {
      const name = destinations[link.href];
      const at = where + " " + link.href;
      const local = [index, home, home + "#apropos", home + "#valeurs"].includes(link.href);
      assert.equal(link.hreflang, local ? lang : "fr", at + " destination language");
      const french = lang !== "fr" && !local;
      assert.equal(/\bFR\b/.test(link.text), french, at + " language marker");
      if (link.href === home) {
        assert.equal(link["aria-label"], copy.home, at + " wordmark");
        assert.ok(link.text.includes(copy.brand), at + " tagline");
        continue;
      }
      assert.equal(link.text.replace(/\bFR\b|↗/g, "").trim(), name, at + " visible label");
      if (french) {
        const accessible = link["aria-label"] || "";
        assert.ok(accessible.includes(name) && accessible.includes(copy.french), at + " accessible label");
      }
    }
  }
}
const health = await (await fetchChecked("/api/health")).json();
assert.equal(health.service, "globesecure-web");
assert.equal(health.ok, true);
if (expected) assert.equal(health.release, expected, "Compiled SHA mismatch");
const pages = [...languages.map(homePath), "/contact", "/carrieres", "/soumission", "/confidentialite", "/portail"];
for (const page of pages) {
  const response = await fetchChecked(page);
  assert.match(response.headers.get("content-type") || "", /html/i, page);
  const html = await response.text();
  assert.ok(html.includes("GlobeSecure") || html.includes("GLOBESECURE"), page + " missing brand");
  const markup = withoutScripts(html);
  const lang = languages.find(locale => homePath(locale) === page);
  const target = checkSkipLink(markup, page, lang || "fr");
  if (lang) {
    assert.equal(target.lang, lang);
    assert.equal(target.tabindex, "-1");
    checkNavigation(markup, page, lang);
    const main = mainContent(markup);
    const mobileHero = checkImages(main, page, catalog(lang));
    const links = anchors(main);
    const tags = html.match(/<link\b[^>]*>/gi) || [];
    assert.equal(linkedUrl(tags, "canonical").pathname, page);
    checkOffice(structuredData(html), main, linkedUrl(tags, "canonical"), homeCopy(lang).hours);
    assert.equal(main.match(/\sid="bureau"/g)?.length, 1, page + " unique office anchor");
    assert.equal(linkedUrl(tags, "alternate", "x-default").pathname, "/");
    for (const other of languages) {
      assert.equal(linkedUrl(tags, "alternate", other).pathname, homePath(other));
      const choices = links.filter(link => link.href === homePath(other));
      assert.equal(choices.length, 1);
      assert.equal(choices[0].lang, other);
      assert.equal(choices[0].hreflang, other);
      assert.equal(choices[0]["aria-current"], lang === other ? "page" : undefined);
    }
    for (const section of ["apropos", "valeurs"]) assert.ok(main.includes('id="' + section + '"'));
    const cards = links.filter(link => link.class === "service-card");
    assert.equal(cards.length, 6);
    for (const [i, service] of catalog(lang).entries()) {
      assert.equal(cards[i].href, servicePath(lang, service.key));
      assert.equal(cards[i].hreflang, lang);
      assert.ok(cards[i].text.includes(service.label));
    }
    for (const path of ["/soumission", "/carrieres", "/contact"]) {
      const actions = links.filter(link => link.href === path);
      assert.equal(actions.length, 1);
      assert.equal(actions[0].hreflang, "fr");
      if (lang !== "fr") assert.ok(actions[0].text.includes(navigationCopy(lang).french));
    }
    // Exercise the packaged local image optimizer, including its native
    // dependency and the original asset. Never request a live image here.
    if (lang === "fr" && ["127.0.0.1", "[::1]"].includes(new URL(base).hostname)) {
      const image = await fetchChecked(mobileHero, 200, { headers: { Accept: "image/webp,image/jpeg" } });
      assert.match(image.headers.get("content-type") || "", /^image\/(?:webp|jpeg)\b/i);
      assert.ok((await image.arrayBuffer()).byteLength > 0, "Empty optimized hero image");
    }
  }
}
const denied = ["/api/agent/shifts", "/api/client/reports", "/api/supervision/active"];
for (const route of denied) await fetchChecked(route, 403);
await fetchChecked("/api/auth/login", 503);
for (const route of ["/api/contact", "/api/careers"]) {
  await fetchChecked(route, 503, { method: "POST", headers: { origin: process.env.CANONICAL_ORIGIN || "https://globesecure.ca", "Content-Type": "application/json" }, body: "{}" });
}
const robots = await (await fetchChecked("/robots.txt")).text();
assert.match(robots, /Disallow: \/agent/);
assert.match(robots, /Disallow: \/client/);
const sitemap = await (await fetchChecked("/sitemap.xml")).text();
const locations = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]);
const listed = locations.map(href => new URL(href).pathname);
if (["127.0.0.1", "[::1]"].includes(new URL(base).hostname)) {
  const response = await fetchChecked("/llms.txt");
  assert.match(response.headers.get("content-type") ?? "", /^text\/plain;\s*charset=utf-8$/i);
  const index = await response.text();
  assert.ok(index.startsWith("# GlobeSecure\n"));
  assert.ok(index.includes("## Français\n") && index.includes("## English\n") && index.includes("## Español\n"));
  const links = [...index.matchAll(/^- \[[^\]\n]+\]\((https?:\/\/[^)\s]+)\)/gm)].map(match => match[1]);
  assert.equal(new Set(links).size, 31);
  assert.deepEqual(links.sort(), [...locations].sort(), "Every public sitemap URL exactly once");
  assert.doesNotMatch(index, /\/(?:api|portail|agent|client|supervision)(?:\/|\)|\s)/i);
}
for (const lang of languages) assert.equal(listed.filter(path => path === homePath(lang)).length, 1);
assert.match(sitemap, /services\/alarmes/);
function linkedUrl(tags, rel, lang) {
  const tag = tags.find(value => value.includes('rel="' + rel + '"') &&
    (!lang || value.toLowerCase().includes('hreflang="' + lang + '"')));
  const href = tag?.match(/\bhref="([^"]+)"/i)?.[1];
  assert.ok(href, "Missing metadata link for " + (lang || rel));
  return new URL(href);
}
function checkBreadcrumb(main, canonical, lang, service, schemas) {
  const path = canonical.pathname;
  const navs = Array.from(main.matchAll(/(<nav\b[^>]*>)([\s\S]*?)<\/nav>/gi))
    .filter(([, tag]) => attrs(tag)["data-breadcrumb"] === "true");
  assert.equal(navs.length, 1, path + " breadcrumb navigation");
  const [, tag, body] = navs[0];
  assert.ok(attrs(tag)["aria-label"]?.trim(), path + " breadcrumb label");
  const list = body.match(/<ol\b[^>]*>([\s\S]*?)<\/ol>/i)?.[1] || "";
  const items = Array.from(list.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi), match => match[1]);
  const paths = service ? [homePath(lang), servicePath(lang), path] : [homePath(lang), path];
  assert.equal(items.length, paths.length, path + " breadcrumb length");
  const visible = items.map((item, i) => {
    const links = anchors(item);
    const name = text(item);
    assert.ok(name, path + " breadcrumb text");
    if (i === items.length - 1) {
      assert.equal(links.length, 0, path + " current breadcrumb must be unlinked");
      const current = item.match(/(<span\b[^>]*>)([\s\S]*?)<\/span>/i);
      assert.equal(attrs(current?.[1])["aria-current"], "page", path + " current breadcrumb");
      assert.equal(text(current[2]), name);
      if (service) assert.equal(name, service.label);
    } else {
      assert.equal(links.length, 1, path + " breadcrumb link");
      assert.equal(links[0].href, paths[i]);
      assert.equal(links[0].hreflang, lang);
      assert.equal(links[0].text, name);
    }
    return { "@type": "ListItem", position: i + 1, name, item: new URL(paths[i], canonical).href };
  });
  const crumbs = schemas.filter(item => item["@type"] === "BreadcrumbList");
  assert.equal(crumbs.length, 1, path + " breadcrumb schema");
  assert.deepEqual(crumbs[0].itemListElement, visible, path + " breadcrumb order and destinations");
  return visible.at(-1).name;
}
function checkCollection(links, canonical, lang, name, collection) {
  const path = canonical.pathname;
  assert.equal(collection.url, canonical.href, path);
  assert.equal(collection.inLanguage, lang, path);
  assert.equal(collection.name, name, path);
  const cards = links.filter(link => /<h2\b/i.test(link.body));
  const services = catalog(lang);
  assert.deepEqual(cards.map(card => card.href), services.map(item => servicePath(lang, item.key)), path + " card order");
  const visible = cards.map(({ href, body }, i) => {
    const title = text(body.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] || "");
    const description = text(body.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] || "");
    const src = attrs(body.match(/<img\b[^>]*>/i)?.[0]).src;
    const image = new URL(src, base).searchParams.get("url");
    assert.equal(title, services[i].label, href);
    assert.equal(description, services[i].summary, href);
    assert.equal(image, services[i].image, href);
    return { "@type": "ListItem", position: i + 1, item: {
      "@type": "Service", name: title, description,
      url: new URL(href, canonical).href, image: new URL(image, canonical).href
    } };
  });
  assert.deepEqual(collection.mainEntity, {
    "@type": "ItemList", numberOfItems: cards.length, itemListElement: visible
  }, path + " structured service cards");
}
function checkComparison(main, path, lang, service) {
  const blocks = Array.from(main.matchAll(/<details\b[^>]*data-service-comparison="true"[^>]*>([\s\S]*?)<\/details>/gi));
  assert.equal(blocks.length, service ? 0 : 1, path + " comparison on index only");
  if (service) return;
  const block = blocks[0][1];
  const copy = comparisonCopy[lang];
  const options = comparisonOptions(lang);
  const pair = ["entreprises", "commerces"].map(key => options.find(item => item.key === key));
  assert.equal(text(block.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i)?.[1] ?? ""), copy.title);
  assert.ok(text(block).includes(copy.example), path + " static example");
  assert.doesNotMatch(block, /<(?:form|input|textarea)\b/i);
  const menus = Array.from(block.matchAll(/(<select\b[^>]*>)([\s\S]*?)<\/select>/gi));
  const cards = Array.from(block.matchAll(/(<article\b[^>]*>)([\s\S]*?)<\/article>/gi));
  assert.equal(menus.length, 2);
  assert.equal(cards.length, 2);
  for (const [index, item] of pair.entries()) {
    const [, tag, menu] = menus[index];
    const [, article, body] = cards[index];
    assert.match(tag, /\sdisabled(?=\s|=|>)/i);
    assert.ok(attrs(article).id && attrs(article).id === attrs(tag)["aria-controls"]);
    const rows = Array.from(menu.matchAll(/(<option\b[^>]*>)([\s\S]*?)<\/option>/gi));
    assert.deepEqual(rows.map(([, option, label]) => [attrs(option).value, text(label)]),
      options.map(option => [option.key, option.label]));
    assert.deepEqual(rows.filter(row => /\sselected(?=\s|=|>)/i.test(row[1])).map(row => attrs(row[1]).value), [item.key]);
    assert.deepEqual(rows.filter(row => /\sdisabled(?=\s|=|>)/i.test(row[1])).map(row => attrs(row[1]).value), [pair[1 - index].key]);
    for (const line of [item.label, item.summary, ...item.points, item.prepare]) assert.ok(text(body).includes(line), line);
    assert.deepEqual(anchors(body).map(link => [link.href, link.hreflang, link["aria-label"]]), [
      [item.href, lang, copy.detail + " · " + item.label],
      [item.href + "#quote-draft", lang, copy.request + " · " + item.label]
    ]);
  }
}
function checkQuoteDraft(main, path, lang, service) {
  const sections = Array.from(main.matchAll(/<section\b[^>]*data-quote-draft="true"[^>]*>([\s\S]*?)<\/section>/gi));
  assert.equal(sections.length, service ? 1 : 0, path + " quote preparation");
  const shortcuts = anchors(main).filter(a => a.href === "#quote-draft");
  assert.equal(shortcuts.length, sections.length);
  if (!service) return;
  const section = sections[0][1];
  const copy = quoteHelp[lang];
  const draft = quoteDraft(quotePlan(lang, service.key), []);
  assert.ok(shortcuts[0].text.includes(copy.title));
  assert.match(section, /<h2\b[^>]*id="quote-draft"[^>]*tabindex="-1"/i);
  assert.doesNotMatch(section, /<form\b|\sname=|<a\b/i);
  const boxes = section.match(/<input\b[^>]*>/gi) || [];
  assert.equal(boxes.length, service.points.length);
  for (const box of boxes) {
    assert.equal(attrs(box).type, "checkbox");
    assert.equal(attrs(box).autocomplete, "off");
    assert.doesNotMatch(box, /\schecked\b/i);
  }
  const labels = Array.from(section.matchAll(/(<label\b[^>]*>)([\s\S]*?)<\/label>/gi));
  assert.deepEqual(labels.map(match => text(match[2])), [...service.points, copy.output]);
  const areas = Array.from(section.matchAll(/(<textarea\b[^>]*>)([\s\S]*?)<\/textarea>/gi));
  assert.equal(areas.length, 1);
  const [, tag, body] = areas[0];
  assert.match(tag, /\sreadonly\b/i);
  assert.equal(attrs(tag).lang, "fr");
  assert.ok(attrs(tag).id && attrs(tag).id === attrs(labels.at(-1)[1]).for);
  assert.equal(decode(body), draft.french, path + " no-script French request");
  assert.ok(text(section).includes(copy.privacy));
  if (lang !== "fr") {
    assert.ok(text(section).includes(copy.meaning));
    assert.ok(text(section).includes(text(draft.local)));
  }
}

async function checkGuide(lang) {
  const path = guidePath(lang);
  const html = await (await fetchChecked(path)).text();
  const markup = withoutScripts(html);
  const target = checkSkipLink(markup, path, lang);
  assert.equal(target.lang, lang);
  assert.equal(target.tabindex, "-1");
  checkNavigation(markup, path, lang);
  assert.equal(listed.filter(item => item === path).length, 1);
  const tags = html.match(/<link\b[^>]*>/gi) || [];
  const canonical = linkedUrl(tags, "canonical");
  assert.equal(canonical.pathname, path);
  assert.equal(linkedUrl(tags, "alternate", "x-default").pathname, guidePath("fr"));
  const main = mainContent(markup);
  const links = anchors(main);
  for (const other of languages) {
    assert.equal(linkedUrl(tags, "alternate", other).pathname, guidePath(other));
    assert.equal(links.filter(a => a.href === guidePath(other) && a.hreflang === other).length, 1);
  }
  const data = structuredData(html);
  const office = Array.from(main.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/gi))
    .filter(section => /<address\b/i.test(section[1]));
  assert.equal(office.length, 1, path + " office with visible hours");
  checkOffice(data, office[0][1], canonical, guideCopy(lang).hours);
  const faq = guideFaqSchema(lang, canonical.origin);
  assert.deepEqual(data.filter(item => item["@type"] !== "LocalBusiness"), [guideSchema(lang, canonical.origin), faq]);
  assert.equal(links.filter(link => link.href === "#questions").length, 1);
  const questions = Array.from(main.matchAll(/<section\b[^>]*aria-labelledby="questions"[^>]*>([\s\S]*?)<\/section>/gi));
  assert.equal(questions.length, 1);
  const heading = questions[0][1].match(/(<h2\b[^>]*>)([\s\S]*?)<\/h2>/i);
  assert.ok(heading);
  assert.equal(attrs(heading[1]).id, "questions");
  assert.equal(attrs(heading[1]).tabindex, "-1");
  assert.equal(text(heading[2]), guideFaqTitle[lang]);
  const answers = Array.from(questions[0][1].matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/gi),
    ([, question, answer]) => [text(question), text(answer)]);
  assert.equal(answers.length, 4);
  assert.deepEqual(answers, faq.mainEntity.map(item => [item.name, item.acceptedAnswer.text]));
  assert.doesNotMatch(main, /<(?:form|textarea|select)\b/i);
  const planner = main.match(/<section\b[^>]*data-coverage="true"[^>]*>([\s\S]*?)<\/section>/i)?.[1];
  assert.ok(planner, path + " coverage planner");
  const copy = coverageCopy[lang];
  assert.equal(links.filter(link => link.href === "#heures").length, 1);
  assert.match(planner, /<h2\b[^>]*id="heures"[^>]*tabindex="-1"/i);
  const explanation = text(planner.split("<fieldset")[0]);
  for (const key of ["title", "formula", "note", "example", "schedules"]) {
    assert.ok(explanation.includes(copy[key]), path + " no-script " + key);
  }
  const fields = Array.from(planner.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/gi), match => match[1]);
  assert.equal(fields.length, 4);
  for (const [index, key] of ["periods", "people", "minimum", "maximum"].entries()) {
    assert.equal(text(fields[index]), copy[key]);
    const input = attrs(fields[index].match(/<input\b[^>]*>/i)?.[0]);
    assert.equal(input.inputmode, index < 2 ? "numeric" : "decimal");
    assert.equal(input.autocomplete, "off");
    assert.ok(!Object.hasOwn(input, "name") && !Object.hasOwn(input, "value"));
  }
  const group = planner.match(/<fieldset\b[^>]*>/i)?.[0];
  assert.match(group, /\shidden\b/i);
  assert.match(group, /\sdisabled\b/i);
  assert.deepEqual(Array.from(planner.matchAll(/<legend\b[^>]*>([\s\S]*?)<\/legend>/gi),
    match => text(match[1])), [copy.schedule + " 1"]);
  const plannerButtons = Array.from(planner.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/gi),
    match => [attrs(match[1]).type, text(match[2])]);
  assert.deepEqual(plannerButtons, [["button", copy.add], ["button", copy.calculate]]);
  assert.match(planner, /role="status"/);
  assert.equal(anchors(planner).length, 0);
  const cards = Array.from(main.matchAll(/(<section\b[^>]*data-sector=[^>]*>)([\s\S]*?)<\/section>/gi));
  assert.equal(cards.length, 6);
  const entries = guideEntries(lang);
  for (const [i, [, tag, body]] of cards.entries()) {
    const entry = entries[i];
    assert.equal(attrs(tag)["data-sector"], entry.key);
    const section = "service-" + entry.number;
    const heading = body.match(/(<h2\b[^>]*>)([\s\S]*?)<\/h2>/i);
    assert.equal(attrs(heading[1]).id, section);
    assert.equal(attrs(heading[1]).tabindex, "-1");
    assert.equal(text(heading[2]), entry.title);
    assert.equal(links.filter(a => a.href === "#" + section).length, 1);
    const boxes = body.match(/<input\b[^>]*>/gi) || [];
    assert.equal(boxes.length, 3);
    for (const box of boxes) {
      assert.equal(attrs(box).type, "checkbox");
      assert.ok(!Object.hasOwn(attrs(box), "name"));
    }
    assert.deepEqual(Array.from(body.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/gi), item => text(item[1])), entry.steps);
    const actions = anchors(body);
    assert.deepEqual(actions.map(a => a.href), [entry.quote, entry.href, "#secteurs"]);
    assert.equal(actions[0].hreflang, "fr");
    assert.equal(actions[1].hreflang, lang);
    assert.ok(actions[0].text.includes(guideCopy(lang).quote));
  }
}

for (const lang of languages) {
  await checkGuide(lang);
  assert.equal(catalog(lang).length, 6, lang + " service images");
  for (const service of [null, ...catalog(lang)]) {
    const path = servicePath(lang, service?.key);
    const response = await fetchChecked(path);
    assert.match(response.headers.get("content-type") || "", /html/i, path);
    const html = await response.text();
    assert.match(html, /GlobeSecure/i, path);
    const markup = withoutScripts(html);
    const mainTarget = checkSkipLink(markup, path, lang);
    assert.equal(mainTarget.lang, lang, path + " main language");
    assert.equal(mainTarget.tabindex, "-1", path + " focusable main");
    checkNavigation(markup, path, lang, service);
    const main = mainContent(markup);
    checkImages(main, path, service ? [service] : catalog(lang));
    const mainLinks = anchors(main);
    const guide = guidePath(lang) + (service ? "#service-" + service.number : "");
    assert.equal(mainLinks.filter(a => a.href === guide && a.hreflang === lang).length, 1, path + " local guide");
    assertServiceActions(main, path, lang, service?.key ?? null);
    checkComparison(main, path, lang, service);
    checkQuoteDraft(main, path, lang, service);
    const links = html.match(/<link\b[^>]*>/gi) || [];
    const canonical = linkedUrl(links, "canonical");
    assert.equal(canonical.pathname, path);
    for (const [locale, target] of Object.entries(alternates(service?.key))) {
      assert.equal(linkedUrl(links, "alternate", locale).pathname, target);
      assert.ok(html.includes('href="' + target + '"'), "Missing switch on " + path);
    }
    assert.ok(sitemap.includes(path + "</loc>"), "Missing sitemap entry for " + path);
    const schemas = structuredData(html);
    assert.ok(schemas.every(item => item["@type"] !== "LocalBusiness"), path + " no office hours on service pages");
    const current = checkBreadcrumb(main, canonical, lang, service, schemas);
    const collections = schemas.filter(item => item["@type"] === "CollectionPage");
    assert.equal(collections.length, service ? 0 : 1, path + " collection schema");
    if (service) {
      const schema = schemas.find(item => item["@type"] === "Service");
      assert.ok(schema, "Missing service metadata for " + path);
      assert.deepEqual(schema.provider, { "@type": "Organization", ...officeIdentity(canonical.origin) });
      assert.equal(schema.name, service.label);
      assert.equal(new URL(schema.url).pathname, path);
      const faq = schemas.find(item => item["@type"] === "FAQPage");
      assert.ok(faq, "Missing FAQ for " + path);
      assert.equal(faq.url, schema.url);
      assert.equal(faq.inLanguage, lang);
      const visible = Array.from(markup.matchAll(/<details><summary>([^<]+)<\/summary><p>([^<]+)<\/p><\/details>/gi),
        match => [match[1], match[2]].map(decode));
      assert.equal(visible.length, 2, path);
      assert.deepEqual(visible, faq.mainEntity.map(item => [item.name, item.acceptedAnswer.text]), path);
    } else {
      checkCollection(mainLinks, canonical, lang, current, collections[0]);
    }
  }
  const missing = servicePath(lang) + "/unknown-service-example";
  const response = await fetchChecked(missing + "?service=IgnoredFixture", 404);
  const missingHtml = await response.text();
  assertNotFound(missingHtml, missing);
  assert.doesNotMatch(mainContent(withoutScripts(missingHtml)), /IgnoredFixture|unknown-service-example/i);
}
const unknownPath = "/unknown-catalog-example";
assertNotFound(await (await fetchChecked(unknownPath, 404)).text(), unknownPath);
assert.doesNotMatch(sitemap, /<loc>[^<]*\/(agent|client|supervision|portail)<\/loc>/);
console.log("All public pages and fail-closed API checks passed.");
