import test from "node:test";
import assert from "node:assert/strict";
import { quoteOrigin, serviceOptions, suggestedService } from "../lib/quote-services.mjs";
import { validateContact } from "../lib/contact.mjs";

const catalogue = ["evenementiel", "sante", "entreprises", "chantiers", "commerces", "alarmes"];
const choices = [...catalogue, "autre"];

test("quote choices have one labelled option per service and no blank placeholder", () => {
  assert.ok(Array.isArray(serviceOptions));
  for (const option of serviceOptions) {
    assert.ok(Array.isArray(option));
    assert.equal(option.length, 2);
    assert.match(option[1], /\S/);
  }
  assert.deepEqual(serviceOptions.map(([code]) => code).sort(), [...choices].sort());
});

test("only a single exact catalogue code can suggest a service", () => {
  for (const code of catalogue) assert.equal(suggestedService(code), code);
  for (const input of [
    undefined, null, false, 0, {}, "", "autre", "inconnu", "constructor",
    "SANTE", " sante", "sante ", "santé", "sante/extra", "sante,alarmes",
    ["sante"], ["sante", "sante"], ["sante", "alarmes"]
  ]) assert.equal(suggestedService(input), "");
});

test("each quote origin links to the exact French catalogue entry with its form label", () => {
  for (const code of catalogue) {
    const [, label] = serviceOptions.find(([value]) => value === code);
    assert.deepEqual(quoteOrigin(code), { code, label, href: "/services/" + code });
  }
});

test("ambiguous or unrecognized service parameters cannot supply a quote origin", () => {
  for (const value of [
    undefined, null, 0, true, {}, { toString: () => "sante" }, ["sante"], ["sante", "sante"], ["sante", "alarmes"],
    "", "autre", "inconnu", "constructor", "__proto__", "SANTE", "santé", " sante", "sante ", "sante\n",
    "../sante", "sante?service=alarmes", "sante#details", "sante&service=alarmes", "//example.invalid/sante",
  ]) assert.equal(quoteOrigin(value), null);
});

test("all seven choices remain valid for a contact request with explicit consent", () => {
  for (const service of choices) {
    const fields = {
      name: "Formulaire test", email: "quote@example.test", service,
      message: "Demande fictive pour un test de validation."
    };
    const result = validateContact({ ...fields, consent: true });
    assert.equal(result.ok, true, service);
    assert.equal(result.data.service, service);
    for (const consent of [undefined, false, "on"]) {
      assert.equal(validateContact({ ...fields, consent }).ok, false, service);
    }
  }
});
