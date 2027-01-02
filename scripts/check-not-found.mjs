import assert from "node:assert/strict";
import { anchors, attrs, text } from "./smoke-markup.mjs";
import { homePath } from "../lib/home.mjs";
import { catalog, languages, servicePath } from "../lib/service-catalog.mjs";

export function assertNotFound(html, path) {
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<!--[\s\S]*?-->/gi, "");
  const metadata = (markup.match(/<meta\b[^>]*>/gi) ?? []).map(attrs);
  assert.ok(metadata.some(meta => meta.name === "robots" && /\bnoindex\b/i.test(meta.content)), path + " noindex");
  assert.ok(!metadata.some(meta => meta["http-equiv"]?.toLowerCase() === "refresh"), path + " no refresh");
  const main = markup.match(/(<main\b[^>]*>)([\s\S]*?)<\/main>/i);
  assert.ok(main, path + " missing recovery content");
  const target = attrs(main[1]);
  assert.equal(target.id, "contenu");
  assert.equal(target.tabindex, "-1");
  assert.equal(target["data-recovery"], "true");
  const body = main[2];
  assert.equal(text(body.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? ""), "404");
  assert.doesNotMatch(body, /<(?:form|input|button|textarea|select)\b/i);
  const menus = Array.from(body.matchAll(/(<nav\b[^>]*>)([\s\S]*?)<\/nav>/gi));
  assert.deepEqual(menus.map(menu => attrs(menu[1]).lang), languages);
  let total = 0;
  for (const [, tag, content] of menus) {
    const { lang, "aria-labelledby": label } = attrs(tag);
    const heading = content.match(/(<h2\b[^>]*>)([\s\S]*?)<\/h2>/i);
    assert.ok(heading && text(heading[2]));
    assert.equal(label, "recovery-" + lang);
    assert.equal(attrs(heading[1]).id, label);
    const links = anchors(content);
    const services = catalog(lang);
    assert.deepEqual(links.map(link => link.href), [
      homePath(lang), servicePath(lang), ...services.map(item => servicePath(lang, item.key))
    ]);
    assert.deepEqual(links.slice(2).map(link => link.text), services.map(item => item.label));
    for (const link of links) {
      assert.equal(link.hreflang, lang);
      assert.equal(link.rel, "noreferrer");
      assert.ok(link.text);
    }
    total += links.length;
  }
  assert.equal(anchors(body).length, total, path + " unexpected destination");
}
