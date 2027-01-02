import test from "node:test";
import assert from "node:assert/strict";
import { loadPublicRoute, withPublicEnv } from "./helpers/public-route.mjs";

const site = "https://forms.invalid";
const message = 'Essai : {"consent":false,"consent":true}, [a,b] et un chemin \\test.\nMerci !';

for (const route of ["contact", "careers"]) {
  test("POST " + route + " rejects duplicate JSON fields before delivery and accepts a corrected request", async t => {
    const { POST, calls } = await loadPublicRoute(route);
    const inbox = route + "@example.invalid";
    withPublicEnv(t, {
      NEXT_PUBLIC_SITE_URL: site, PRIVACY_POLICY_APPROVED: "true", GLOBESECURE_TRUST_PROXY_HEADERS: "false",
      [route === "contact" ? "CONTACT_TO_EMAIL" : "CAREERS_TO_EMAIL"]: inbox
    });
    const post = body => POST(new Request(site + "/api/" + route, {
      method: "POST", headers: { origin: site, "content-type": "application/json" }, body
    }));
    const form = {
      name: "Formulaire test", email: "form@example.invalid", message, website: "", consent: true,
      ...(route === "contact" ? { service: "alarmes" } : { interest: "agent" })
    };
    const valid = JSON.stringify(form);
    // Each prefix is a real JSON member. A last-value-wins parser would
    // silently accept the otherwise valid form that follows it.
    for (const prefix of [
      '"consent":false', '"consent":true', '"con\\u0073ent" : false',
      '"email":"other@example.invalid"', '"\\u0065mail":"form@example.invalid"',
      '"website":"private-test-value"', '"message":"private-test-value"',
      route === "contact" ? '"service":"chantiers"' : '"interest":"supervision"'
    ]) {
      const response = await post("{\n" + prefix + ",\n" + valid.slice(1));
      assert.equal(response.status, 400, prefix);
      assert.deepEqual(await response.json(), { error: "Un champ du formulaire est répété." }, prefix);
      assert.deepEqual(calls, [], prefix);
    }
    // Quoted punctuation inside a string does not introduce JSON members.
    const accepted = await post(valid);
    assert.equal(accepted.status, 201);
    assert.deepEqual(await accepted.json(), { ok: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].to, inbox);
    assert.equal(calls[0].replyTo, form.email);
    assert.ok(calls[0].text.endsWith(message));
  });
}
