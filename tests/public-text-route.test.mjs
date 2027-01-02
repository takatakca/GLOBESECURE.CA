import test from "node:test";
import assert from "node:assert/strict";
import { loadPublicRoute, withPublicEnv } from "./helpers/public-route.mjs";

const site = "https://forms.invalid";
const marker = "private-fixture";
const message = "Essai multilingue à Montréal.\nCréneau\tAprès-midi 🕓";

for (const route of ["contact", "careers"]) {
  test("POST " + route + " refuses malformed text privately and preserves valid multiline messages", async t => {
    const { POST, calls } = await loadPublicRoute(route);
    const contact = route === "contact";
    const inbox = route + "@example.invalid";
    withPublicEnv(t, {
      NEXT_PUBLIC_SITE_URL: site, PRIVACY_POLICY_APPROVED: "true", GLOBESECURE_TRUST_PROXY_HEADERS: "false",
      [contact ? "CONTACT_TO_EMAIL" : "CAREERS_TO_EMAIL"]: inbox
    });
    const form = {
      name: "Équipe Démo 雪", email: "form@example.invalid", message, website: "", consent: true,
      ...(contact ? { organization: "Équipe test", phone: "", service: "alarmes" }
        : { city: "Montréal", interest: "agent" })
    };
    const post = fields => POST(new Request(site + "/api/" + route, {
      method: "POST", headers: { origin: site, "content-type": "application/json" },
      body: JSON.stringify({ ...form, ...fields })
    }));

    const location = contact ? "organization" : "city";
    const choice = contact ? "service" : "interest";
    for (const [field, value] of [
      ["name", marker + "\r\nObjet"], ["name", marker + "\u2028suite"], ["name", marker + "\ud800"],
      ["name", [marker]], ["email", [form.email]], ["email", form.email + "\n"],
      [location, marker + "\u2029suite"], [location, marker + "\tpartie"],
      [location, marker + "\u007f"], [location, marker + "\udc00"], [location, null],
      [choice, form[choice] + "\r"], [choice, [form[choice]]],
      ...(contact ? [["phone", marker + "\n123"], ["phone", 123]] : []),
      ["message", message + "\0" + marker], ["message", message + "\u001b" + marker],
      ["message", message + "\ud800" + marker], ["message", { text: marker }],
      ["website", [marker]], ["website", null], ["website", "\n"], ["website", marker + "\udc00"]
    ]) {
      const response = await post({ [field]: value });
      assert.equal(response.status, 400, field);
      const result = await response.json();
      assert.deepEqual(Object.keys(result), ["error"]);
      assert.match(result.error, /\S/);
      assert.ok(!result.error.includes(marker));
      assert.deepEqual(calls, []);
    }

    const accepted = await post({});
    assert.equal(accepted.status, 201);
    assert.deepEqual(await accepted.json(), { ok: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].to, inbox);
    assert.ok(calls[0].text.includes("Nom : " + form.name + "\n"));
    assert.ok(calls[0].text.endsWith("\n\n" + message));
  });
}
