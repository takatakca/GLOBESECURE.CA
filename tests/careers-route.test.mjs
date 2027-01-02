import test from "node:test";
import assert from "node:assert/strict";
import { loadPublicRoute, withPublicEnv } from "./helpers/public-route.mjs";

const { POST, calls } = await loadPublicRoute("careers");
const site = "https://forms.invalid";
const inbox = "careers@example.invalid";
const form = {
  name: "  Test carrière  ", email: "  candidate@example.invalid  ",
  city: "  Ville fictive  ", interest: "supervision", consent: true,
  message: "  Je cherche un poste en supervision.  "
};

const cases = [
  ["privacy approval missing", 503, { approved: "false" }],
  ["missing recipient", 503, { to: "" }],
  ["invalid recipient", 503, { to: "invalid" }],
  ["wrong origin", 403, { origin: "https://elsewhere.invalid" }],
  ["wrong content type", 415, { type: "text/plain" }],
  ["malformed JSON", 400, { raw: "{" }],
  ["oversized body", 413, { raw: "x".repeat(12001) }],
  ["missing consent", 400, { fields: { consent: undefined } }],
  ["unsupported interest", 400, { fields: { interest: "unknown" } }],
  ["invalid reply address", 400, { fields: { email: "a,b@example.invalid" } }],
  ["filled honeypot", 400, { fields: { website: "trap" } }],
  ["failed delivery", 502, { fields: { email: "fail@example.invalid" } }],
  ["normalized receipt", 201, {}]
];

for (const [label, status, opts] of cases) {
  test("POST careers / " + label, async t => {
    withPublicEnv(t, {
      PRIVACY_POLICY_APPROVED: opts.approved ?? "true",
      NEXT_PUBLIC_SITE_URL: site,
      CAREERS_TO_EMAIL: opts.to ?? inbox,
      GLOBESECURE_TRUST_PROXY_HEADERS: "false"
    });
    const before = calls.length;
    const response = await POST(new Request(site + "/api/careers", {
      method: "POST",
      headers: { origin: opts.origin ?? site, "content-type": opts.type ?? "application/json" },
      body: opts.raw ?? JSON.stringify({ ...form, ...opts.fields })
    }));
    assert.equal(response.status, status);
    assert.equal(calls.length - before, status === 201 || status === 502 ? 1 : 0);
    const result = await response.json();
    if (status !== 201) {
      assert.match(result.error, /\S/);
      assert.deepEqual(Object.keys(result), ["error"]);
      if (status === 502) assert.equal(calls.at(-1).replyTo, "fail@example.invalid");
      return;
    }
    assert.deepEqual(result, { ok: true });
    const delivery = calls.at(-1);
    assert.equal(delivery.to, inbox);
    assert.equal(delivery.replyTo, form.email.trim());
    assert.match(delivery.subject, /supervision/);
    const lines = delivery.text.split("\n");
    for (const value of [form.name, form.email, form.city, form.interest]) {
      assert.ok(lines.some(line => line.endsWith(" : " + value.trim())));
    }
    assert.equal(lines.at(-1), form.message.trim());
  });
}
