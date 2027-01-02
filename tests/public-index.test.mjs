import test from "node:test";
import assert from "node:assert/strict";
import { publicIndex } from "../lib/public-index.mjs";
import { homePath } from "../lib/home.mjs";
import { catalog, servicePath } from "../lib/service-catalog.mjs";
import { guidePath } from "../lib/montreal-guide.mjs";

const sections = new Map([["Français", "fr"], ["English", "en"], ["Español", "es"],
  ["Pages pratiques en français", null]]);
const practical = ["/carrieres", "/contact", "/soumission", "/confidentialite"];

for (const base of ["https://index.example.invalid", "http://preview.example.invalid:8080"]) {
  test("the public index links once to each canonical page in its own section on " + base, () => {
    const markdown = publicIndex(base);
    assert.equal(typeof markdown, "string");
    assert.equal(publicIndex(base + "/"), markdown);
    assert.equal(Buffer.from(markdown, "utf8").toString("utf8"), markdown);
    assert.doesNotMatch(markdown, /\uFFFD/);
    assert.equal(markdown.split(/\r?\n/, 1)[0], "# GlobeSecure");
    const headings = [...markdown.matchAll(/^## (.+)$/gm)];
    assert.deepEqual(headings.map(match => match[1]), [...sections.keys()]);

    const links = [...markdown.matchAll(/\[([^\]\r\n]*)\]\(([^)\r\n]*)\)/g)];
    assert.equal(links.length, 31);
    assert.equal(new Set(links.map(match => match[2])).size, 31);
    assert.equal(markdown.match(/https?:\/\//gi)?.length, links.length);
    for (const [, label, href] of links) {
      assert.ok(label.trim());
      const url = new URL(href);
      assert.equal(url.origin, base);
      assert.equal(href, base + url.pathname);
    }

    for (const [i, heading] of headings.entries()) {
      const lang = sections.get(heading[1]);
      const paths = lang ? [homePath(lang), servicePath(lang), guidePath(lang),
        ...catalog(lang).map(service => servicePath(lang, service.key))] : practical;
      const end = headings[i + 1]?.index ?? markdown.length;
      const actual = links.filter(link => link.index > heading.index && link.index < end).map(link => link[2]);
      assert.deepEqual(actual.sort(), paths.map(path => base + path).sort(), heading[1]);
    }
  });
}

test("the public index rejects bases containing credentials, a path, a query or a fragment", () => {
  for (const base of [
    "ftp://example.invalid", "file:///private", "javascript:void(0)", "//example.invalid",
    "https://user@example.invalid", "https://:secret@example.invalid", "https://user:secret@example.invalid",
    "https://example.invalid/agent", "https://example.invalid/en/", "https://example.invalid/?service=chantiers",
    "https://example.invalid#section"
  ]) assert.throws(() => publicIndex(base), base);
});
