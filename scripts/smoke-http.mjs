import assert from "node:assert/strict";
import { alternates, catalog, languages, servicePath } from "../lib/service-catalog.mjs";
import { navigationCopy } from "../lib/navigation-copy.mjs";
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
const decode = value => value.replace(/&#x27;|&#39;|&apos;/gi, "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const text = html => decode(html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
function attrs(tag = "") {
  return Object.fromEntries(Array.from(tag.matchAll(/\s([\w:-]+)\s*=\s*(["'])(.*?)\2/gs),
    ([, key, , value]) => [key.toLowerCase(), decode(value)]));
}
function anchors(html) {
  return Array.from(html.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>/gi),
    ([, tag, body]) => ({ ...attrs(tag), body, text: text(body) }));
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
  if (path === "/") {
    originals.set(hero, "Visuel de l'agence GlobeSecure");
    originals.set("/original-site/globe1.jpeg", "Présentation visuelle de GlobeSecure");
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
  if (path === "/") assert.ok(mobileHero, "Missing mobile hero candidate");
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
  for (const [region, html, label] of [
    ["mobile", mobile, copy.mobile], ["desktop", header.replace(mobile, ""), copy.primary], ["footer", footer, copy.footer]
  ]) {
    const where = path + " " + region;
    assert.equal(attrs(html.match(/<nav\b[^>]*>/i)?.[0])["aria-label"], label, where + " navigation label");
    const destinations = {
      [index]: region === "footer" ? copy.allServices : copy.services,
      [quote]: region === "desktop" ? copy.quote : copy.shortQuote,
      "/carrieres": copy.careers, "/contact": copy.contact, "/portail": copy.portals,
      ...(region === "mobile" ? {} : { "/": copy.home }),
      ...(region === "footer" ? { "/confidentialite": copy.privacy } : { "/#apropos": copy.about, "/#valeurs": copy.values })
    };
    const links = anchors(html);
    assert.deepEqual(links.map(link => link.href).sort(), Object.keys(destinations).sort(), where + " destinations");
    for (const link of links) {
      const name = destinations[link.href];
      const at = where + " " + link.href;
      assert.equal(link.hreflang, link.href === index ? lang : "fr", at + " destination language");
      const french = lang !== "fr" && link.href !== index;
      assert.equal(/\bFR\b/.test(link.text), french, at + " language marker");
      if (link.href === "/") {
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
const pages = ["/", "/contact", "/carrieres", "/soumission", "/confidentialite", "/portail"];
for (const page of pages) {
  const response = await fetchChecked(page);
  assert.match(response.headers.get("content-type") || "", /html/i, page);
  const html = await response.text();
  assert.ok(html.includes("GlobeSecure") || html.includes("GLOBESECURE"), page + " missing brand");
  const markup = withoutScripts(html);
  checkSkipLink(markup, page, "fr");
  if (page === "/") {
    checkNavigation(markup, page, "fr");
    const mobileHero = checkImages(mainContent(markup), page, catalog("fr"));
    // Exercise the packaged local image optimizer, including its native
    // dependency and the original asset. Never request a live image here.
    if (["127.0.0.1", "[::1]"].includes(new URL(base).hostname)) {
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
  const paths = service ? ["/", servicePath(lang), path] : ["/", path];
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
      assert.equal(links[0].hreflang, i === 0 ? "fr" : lang);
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
for (const lang of languages) {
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
    const contactLinks = mainLinks.filter(link => /^\/(?:soumission|contact)(?:[?#]|$)/.test(link.href));
    const expectedContact = service ? "/soumission?service=" + service.key : "/contact";
    assert.equal(contactLinks.length, 1, path + " missing or ambiguous contact link");
    assert.equal(contactLinks[0].href, expectedContact, path + " incorrect destination");
    assert.equal(contactLinks[0].hreflang, "fr", path + " destination language");
    const links = html.match(/<link\b[^>]*>/gi) || [];
    const canonical = linkedUrl(links, "canonical");
    assert.equal(canonical.pathname, path);
    for (const [locale, target] of Object.entries(alternates(service?.key))) {
      assert.equal(linkedUrl(links, "alternate", locale).pathname, target);
      assert.ok(html.includes('href="' + target + '"'), "Missing switch on " + path);
    }
    assert.ok(sitemap.includes(path + "</loc>"), "Missing sitemap entry for " + path);
    const schemas = Array.from(html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi),
      match => JSON.parse(match[1]));
    const current = checkBreadcrumb(main, canonical, lang, service, schemas);
    const collections = schemas.filter(item => item["@type"] === "CollectionPage");
    assert.equal(collections.length, service ? 0 : 1, path + " collection schema");
    if (service) {
      const schema = schemas.find(item => item["@type"] === "Service");
      assert.ok(schema, "Missing service metadata for " + path);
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
  await fetchChecked(servicePath(lang) + "/unknown-service-example", 404);
}
assert.doesNotMatch(sitemap, /<loc>[^<]*\/(agent|client|supervision|portail)<\/loc>/);
console.log("All public pages and fail-closed API checks passed.");
