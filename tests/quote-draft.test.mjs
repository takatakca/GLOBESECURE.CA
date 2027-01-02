import test from "node:test";
import assert from "node:assert/strict";
import { validateContact } from "../lib/contact.mjs";
import { quotePlan } from "../lib/quote-plan.mjs";
import { quoteDraft } from "../lib/quote-draft.mjs";
import { catalog } from "../lib/service-catalog.mjs";

function checkMessage(message, service, indexes) {
  assert.equal(typeof message, "string");
  assert.ok(message.includes(service.label));
  assert.ok(message.trim().length >= 15 && message.length <= 3000);
  const lines = message.split(/\r?\n/).filter(line => line.trim());
  assert.ok(lines.length >= 2);
  assert.deepEqual(lines.filter(line => line.startsWith("- ")), indexes.map(i => "- " + service.points[i]));
  assert.doesNotMatch(message, /https?:\/\/|www\.|mailto:|tel:|@|\/soumission|\/contact|\?service=/i);
  const contact = validateContact({
    name: "Formulaire test", email: "quote@example.test", service: service.key, message, consent: true
  });
  assert.equal(contact.ok, true);
}

for (const lang of ["fr", "en", "es"]) {
  test(lang + " drafts pair every topic subset with the French catalog in display order", () => {
    for (const local of catalog(lang)) {
      const french = catalog("fr").find(service => service.key === local.key);
      const plan = quotePlan(lang, local.key);
      assert.equal(local.points.length, french.points.length);
      assert.deepEqual(plan, {
        lang, label: local.label, frenchLabel: french.label,
        topics: local.points.map((label, i) => ({ label, french: french.points[i] }))
      });
      const all = local.points.map((_, i) => i);
      for (let mask = 0; mask < 2 ** all.length; mask++) {
        const indexes = all.filter(i => mask & (1 << i));
        const draft = quoteDraft(plan, Object.freeze([...indexes].reverse()));
        assert.deepEqual(Object.keys(draft).sort(), ["french", "local"]);
        checkMessage(draft.french, french, indexes);
        checkMessage(draft.local, local, indexes);
        if (lang === "fr") assert.equal(draft.local, draft.french);
      }
    }
  });
}

test("plans require an exact supported language and canonical public key", () => {
  for (const lang of [null, "FR", "en-CA", "it", ["fr"]]) {
    assert.throws(() => quotePlan(lang, "chantiers"));
  }
  for (const key of [null, "autre", " chantiers", "CHANTIERS", "chantiers?name=test", ["chantiers"]]) {
    assert.throws(() => quotePlan("fr", key));
  }
  for (const lang of ["en", "es"]) {
    const translated = catalog(lang).find(service => service.slug !== service.key);
    assert.throws(() => quotePlan(lang, translated.slug));
  }
});

test("extra contact details and links never enter a draft", () => {
  const plan = quotePlan("es", "sante");
  const extras = { name: "Example", email: "private@example.test", href: "/contact?ref=example" };
  assert.deepEqual(quoteDraft({ ...plan, ...extras }, [0]), quoteDraft(plan, [0]));
});

test("invalid or repeated choices cannot produce even a partial draft", () => {
  const plan = quotePlan("en", "chantiers");
  for (const selected of [
    undefined, null, "0", {}, [null], ["1"], [0, -1], [0, plan.topics.length],
    [1.5], [NaN], [0, 0], [1, 0, 1], new Array(1)
  ]) {
    assert.equal(quoteDraft(plan, selected), null);
  }
});
