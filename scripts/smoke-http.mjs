import assert from "node:assert/strict";
import { alternates, catalog, languages, servicePath } from "../lib/service-catalog.mjs";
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
function checkNavigation(markup, path, lang, service = null) {
  const header = markup.match(/<header\b[^>]*>[\s\S]*?<\/header>/i)?.[0] || "";
  const mobile = header.match(/<details\b[^>]*>[\s\S]*?<\/details>/i)?.[0] || "";
  const footer = markup.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/i)?.[0] || "";
  const quote = service ? "/soumission?service=" + service.key : "/soumission";
  const indexes = languages.map(locale => servicePath(locale));
  for (const [region, html] of [["mobile", mobile], ["desktop", header.replace(mobile, "")], ["footer", footer]]) {
    const links = (html.match(/<a\b[^>]*>/gi) || []).map(tag => ({
      href: tag.match(/\shref="([^"]+)"/i)?.[1],
      lang: tag.match(/\shreflang="([^"]+)"/i)?.[1]
    }));
    const where = path + " " + region;
    assert.deepEqual(links.filter(link => indexes.includes(link.href)),
      [{ href: servicePath(lang), lang }], where + " service index");
    assert.deepEqual(links.filter(link => /^\/soumission(?:[?#]|$)/.test(link.href)),
      [{ href: quote, lang: "fr" }], where + " quote");
    assert.deepEqual(links.map(link => link.href).filter(href => /^\/contact(?:[?#]|$)/.test(href)),
      ["/contact"], where + " general contact");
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
  if (page === "/") checkNavigation(withoutScripts(html), page, "fr");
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
function linkedPath(tags, rel, lang) {
  const tag = tags.find(value => value.includes('rel="' + rel + '"') &&
    (!lang || value.toLowerCase().includes('hreflang="' + lang + '"')));
  const href = tag?.match(/\bhref="([^"]+)"/i)?.[1];
  assert.ok(href, "Missing metadata link for " + (lang || rel));
  return new URL(href).pathname;
}
for (const lang of languages) {
  for (const service of [null, ...catalog(lang)]) {
    const path = servicePath(lang, service?.key);
    const response = await fetchChecked(path);
    assert.match(response.headers.get("content-type") || "", /html/i, path);
    const html = await response.text();
    assert.match(html, /GlobeSecure/i, path);
    assert.ok(html.match(/<main\b[^>]*>/i)?.[0].includes('lang="' + lang + '"'), path);
    const markup = withoutScripts(html);
    checkNavigation(markup, path, lang, service);
    const main = markup.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || "";
    const contactLinks = (main.match(/<a\b[^>]*>/gi) || [])
      .filter(tag => /\shref="\/(?:soumission|contact)(?:[?#"])/i.test(tag));
    const expectedContact = service ? "/soumission?service=" + service.key : "/contact";
    assert.equal(contactLinks.length, 1, path + " missing or ambiguous contact link");
    assert.ok(contactLinks[0].includes('href="' + expectedContact + '"'), path + " incorrect destination");
    assert.match(contactLinks[0], /\shreflang="fr"/i, path + " destination language");
    const links = html.match(/<link\b[^>]*>/gi) || [];
    assert.equal(linkedPath(links, "canonical"), path);
    for (const [locale, target] of Object.entries(alternates(service?.key))) {
      assert.equal(linkedPath(links, "alternate", locale), target);
      assert.ok(html.includes('href="' + target + '"'), "Missing switch on " + path);
    }
    assert.ok(sitemap.includes(path + "</loc>"), "Missing sitemap entry for " + path);
    if (service) {
      const schemas = Array.from(html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi),
        match => JSON.parse(match[1]));
      const schema = schemas.find(item => item["@type"] === "Service");
      assert.ok(schema, "Missing service metadata for " + path);
      assert.equal(schema.name, service.label);
      assert.equal(new URL(schema.url).pathname, path);
      const faq = schemas.find(item => item["@type"] === "FAQPage");
      assert.ok(faq, "Missing FAQ for " + path);
      assert.equal(faq.url, schema.url);
      assert.equal(faq.inLanguage, lang);
      const visible = Array.from(markup.matchAll(/<details><summary>([^<]+)<\/summary><p>([^<]+)<\/p><\/details>/gi),
        match => [match[1], match[2]].map(text => text.replaceAll("&#x27;", "'").replaceAll("&amp;", "&")));
      assert.equal(visible.length, 2, path);
      assert.deepEqual(visible, faq.mainEntity.map(item => [item.name, item.acceptedAnswer.text]), path);
    } else {
      for (const item of catalog(lang)) assert.ok(html.includes('href="' + servicePath(lang, item.key) + '"'), item.key);
    }
  }
  await fetchChecked(servicePath(lang) + "/unknown-service-example", 404);
}
assert.doesNotMatch(sitemap, /<loc>[^<]*\/(agent|client|supervision|portail)<\/loc>/);
console.log("All public pages and fail-closed API checks passed.");
