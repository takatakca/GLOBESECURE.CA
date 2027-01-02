import assert from "node:assert/strict";

export function assertQuoteAccess(html, path, state, service = "") {
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<!--[\s\S]*?-->/gi, "");
  const links = Array.from(markup.matchAll(/<a\b[^>]*\shref\s*=\s*["']([^"']*)["']/gi), m => m[1]);
  const ids = Array.from(markup.matchAll(/<[a-z][^>]*\sid\s*=\s*["']([^"']*)["']/gi), m => m[1]);
  const intake = markup.match(/<section\b[^>]*\sdata-intake\s*=\s*["']([^"']+)["']/i);
  assert.equal(intake?.[1], state, path + " intake status");
  assert.ok(links.includes("/confidentialite"), path + " missing privacy link");
  assert.ok(!links.some(href => /^\s*(?:tel|mailto):/i.test(href)), path + " unexpected phone or email link");

  const target = state === "available" ? "demande" : "coordonnees";
  assert.ok(links.includes("#" + target), path + " missing link to #" + target);
  assert.equal(ids.filter(id => id === target).length, 1, path + " must have one target for #" + target);
  if (state === "available") {
    const form = markup.match(/<form\b[^>]*\saction\s*=\s*["']([^"']*)["']/i);
    assert.equal(form?.[1], "/api/contact", path + " quote form action");
    const menu = markup.match(/<select\b[^>]*\sname="service"[^>]*>([\s\S]*?)<\/select>/i);
    assert.ok(menu, path + " missing service menu");
    const selected = Array.from(menu[1].matchAll(/<option\b[^>]*>/gi), match => match[0])
      .filter(tag => /\sselected(?=\s|=|>)/i.test(tag));
    assert.equal(selected.length, 1, path + " must have a single initial option");
    assert.equal(selected[0].match(/\svalue="([^"]*)"/i)?.[1], service, path + " initial service");
    const consent = markup.match(/<input\b[^>]*\sname="consent"[^>]*>/i);
    assert.ok(consent, path + " missing consent");
    assert.doesNotMatch(consent[0], /\schecked(?=\s|=|>)/i, path + " consent must remain unchecked");
  } else {
    assert.doesNotMatch(markup, /<form\b/i, path + " intake unavailable but form present");
    assert.ok(!links.includes("#demande"), path + " link to unavailable quote form");
  }
}
