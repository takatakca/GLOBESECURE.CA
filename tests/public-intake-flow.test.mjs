import test from "node:test";
import assert from "node:assert/strict";
import { createSubmission } from "../lib/public-intake.mjs";
import { suggestedService } from "../lib/quote-services.mjs";
import { loadPublicRoute, withPublicEnv } from "./helpers/public-route.mjs";

const site = "https://public-intake.invalid";
const destinations = { contact: "quotes@example.invalid", careers: "careers@example.invalid" };

// Connect the client to the POST handler directly. The only substitutes
// are the HTTP boundary and the existing in-memory outbox.
async function formFlow(t, name, { approved = true, receive = response => response } = {}) {
  withPublicEnv(t, {
    NEXT_PUBLIC_SITE_URL: site, GLOBESECURE_TRUST_PROXY_HEADERS: "false",
    PRIVACY_POLICY_APPROVED: String(approved),
    CONTACT_TO_EMAIL: destinations.contact, CAREERS_TO_EMAIL: destinations.careers
  });
  const { POST, calls } = await loadPublicRoute(name);
  const endpoint = "/api/" + name;
  const exchanges = [];
  const submit = createSubmission(endpoint, async (path, options) => {
    const headers = new Headers(options.headers);
    headers.set("Origin", site);
    const request = new Request(site + path, { ...options, headers });
    const response = await POST(request);
    exchanges.push({ path, status: response.status, body: JSON.parse(options.body) });
    return receive(response);
  });
  const fields = new FormData();
  fields.set("name", "  Formulaire témoin  ");
  fields.set("email", "  test+form@example.invalid  ");
  fields.set("message", "  Demande de renseignements.\nDeuxième ligne du texte.  ");
  fields.set("website", "");
  fields.set("consent", "on");
  fields.set("to", "discarded@example.invalid");
  if (name === "contact") {
    fields.set("service", suggestedService("chantiers"));
    fields.set("organization", "  Équipe témoin  ");
    fields.set("phone", "  555-0100  ");
    fields.set("city", "discarded");
  } else {
    fields.set("interest", "supervision");
    fields.set("city", "  Ville témoin  ");
    fields.set("service", "discarded");
  }
  return { fields, submit, exchanges, calls };
}

for (const name of ["contact", "careers"]) {
  test(name + " a cacheable receipt after acceptance requires manual review without another delivery", async t => {
    const { fields, submit, exchanges, calls } = await formFlow(t, name, {
      receive(response) {
        response.headers.set("Cache-Control", "private, no-store, public");
        return response;
      }
    });
    const result = await submit(fields);
    assert.equal(result.uncertain, true);
    assert.equal(await submit(fields), null);
    assert.equal(submit.allowRetry(), true);
    assert.equal(submit.allowRetry(), false);
    assert.deepEqual(exchanges.map(item => item.status), [201]);
    assert.equal(calls.length, 1);
  });

  test(name + " carries only consented, corrected form values through POST to one outbox", async t => {
    const { fields, submit, exchanges, calls } = await formFlow(t, name);
    fields.delete("consent");
    assert.equal((await submit(fields)).field, "consent");
    assert.equal(exchanges.length, 0);
    assert.equal(calls.length, 0);
    fields.set("consent", "on");
    if (name === "contact") {
      assert.equal(fields.get("service"), "chantiers");
      fields.set("service", "evenementiel");
    }
    const first = submit(fields);
    assert.equal(await submit(fields), null);
    assert.deepEqual(await first, { ok: true });
    assert.equal(await submit(fields), null);
    assert.deepEqual(exchanges, [{
      path: "/api/" + name, status: 201,
      body: {
        name: "Formulaire témoin", email: "test+form@example.invalid", consent: true,
        message: fields.get("message").trim(),
        ...(name === "contact"
          ? { service: "evenementiel", organization: "Équipe témoin", phone: "555-0100" }
          : { interest: "supervision", city: "Ville témoin" })
      }
    }]);
    assert.equal(calls.length, 1);
    const [mail] = calls;
    assert.equal(mail.to, destinations[name]);
    assert.equal(mail.replyTo, "test+form@example.invalid");
    assert.ok(mail.text.endsWith(fields.get("message").trim()));
    assert.ok(mail.text.includes(name === "contact" ? "Équipe témoin" : "Ville témoin"));
    assert.match(mail.subject, name === "contact" ? /evenementiel/ : /supervision/);
    assert.doesNotMatch(JSON.stringify(mail), /discarded|chantiers/);
  });

  test(name + " cannot bypass a closed intake with a previously rendered form", async t => {
    const { fields, submit, exchanges, calls } = await formFlow(t, name, { approved: false });
    const result = await submit(fields);
    assert.equal(result.ok, false);
    assert.notEqual(result.uncertain, true);
    assert.deepEqual(exchanges.map(item => item.status), [503]);
    assert.equal(calls.length, 0);
  });

  test(name + " losing the route receipt after acceptance does not cause a second delivery", async t => {
    const { fields, submit, exchanges, calls } = await formFlow(t, name, {
      receive: () => { throw new Error("synthetic lost receipt"); }
    });
    const result = await submit(fields);
    assert.equal(result.uncertain, true);
    assert.equal(await submit(fields), null);
    assert.equal(submit.allowRetry(), true);
    assert.equal(submit.allowRetry(), false);
    assert.deepEqual(exchanges.map(item => item.status), [201]);
    assert.equal(calls.length, 1, "review alone never sends");
  });
}
