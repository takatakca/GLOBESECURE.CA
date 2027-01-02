import assert from "node:assert/strict";

export function assertQuoteAccess(html, path, state) {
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
  } else {
    assert.doesNotMatch(markup, /<form\b/i, path + " intake unavailable but form present");
    assert.ok(!links.includes("#demande"), path + " link to unavailable quote form");
  }
}
