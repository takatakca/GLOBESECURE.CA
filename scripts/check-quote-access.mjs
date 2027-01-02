import assert from "node:assert/strict";
import { quoteOrigin } from "../lib/quote-services.mjs";
import { assertIntakeConsent } from "./check-career-access.mjs";

export const quoteOriginCases = [
  ...["evenementiel", "chantiers", "sante", "entreprises", "commerces", "alarmes"].map(code => [
    "/soumission?service=" + code + "&consent=on&name=IgnoredFixture&return=%2Fportail", code,
  ]),
  ["/soumission?service=sante&service=alarmes", ""],
  ["/soumission?service=sante&service=sante", ""],
  ["/soumission?service=autre", ""],
  ["/soumission?service=chantiers%3Fname%3DIgnoredFixture", ""],
  ["/contact?service=chantiers", ""],
];

function assertOrigin(markup, path, service) {
  const expected = quoteOrigin(service);
  const blocks = Array.from(markup.matchAll(/(<aside\b[^>]*\sdata-quote-origin="([^"]*)"[^>]*>)([\s\S]*?)<\/aside>/gi));
  assert.equal(blocks.length, expected ? 1 : 0, path + " reference count");
  assert.doesNotMatch(markup, /IgnoredFixture/, path + " unexpected query value in visible markup");
  if (!expected) return;
  const [, tag, code, body] = blocks[0];
  assert.equal(code, expected.code);
  assert.ok(tag.includes('aria-label="Service de référence"'));
  assert.ok(body.includes("<strong>" + expected.label + "</strong>"), path + " reference label");
  const links = body.match(/<a\b[^>]*>/gi) || [];
  assert.equal(links.length, 1);
  assert.equal(links[0].match(/\shref="([^"]*)"/i)?.[1], expected.href);
  assert.match(links[0], /\shreflang="fr"/i);
  assert.match(links[0], /\srel="noreferrer"/i);
  assert.ok(links[0].includes('aria-label="Revoir la fiche · ' + expected.label + '"'));
}

export function assertQuoteAccess(html, path, state, service = "") {
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<!--[\s\S]*?-->/gi, "");
  assertOrigin(markup, path, service);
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
    const forms = Array.from(markup.matchAll(/(<form\b[^>]*>)([\s\S]*?)<\/form>/gi));
    assert.equal(forms.length, 1, path + " quote form count");
    const [[, tag, form]] = forms;
    assert.equal(tag.match(/\saction\s*=\s*["']([^"']*)["']/i)?.[1], "/api/contact", path + " quote form action");
    const menu = form.match(/<select\b[^>]*\sname="service"[^>]*>([\s\S]*?)<\/select>/i);
    assert.ok(menu, path + " missing service menu");
    const selected = Array.from(menu[1].matchAll(/<option\b[^>]*>/gi), match => match[0])
      .filter(tag => /\sselected(?=\s|=|>)/i.test(tag));
    assert.equal(selected.length, 1, path + " must have a single initial option");
    assert.equal(selected[0].match(/\svalue="([^"]*)"/i)?.[1], service, path + " initial service");
    assertIntakeConsent(form, path);
  } else {
    assert.doesNotMatch(markup, /<form\b/i, path + " intake unavailable but form present");
    assert.ok(!links.includes("#demande"), path + " link to unavailable quote form");
  }
}
