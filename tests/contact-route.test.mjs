import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Load the route with an in-memory outbox. Reject unknown imports before execution.
const route = new URL("../app/api/contact/route.js", import.meta.url);
const moduleUrl = source => "data:text/javascript," + encodeURIComponent(source);
const outboxUrl = moduleUrl(`
  export const calls = [];
  export const smtpConfig = () => ({ ok: true });
  export const recipient = value => value;
  export async function sendMail(payload) {
    calls.push(payload);
    return { ok: payload.replyTo !== "fail@example.invalid" };
  }
`);
const { calls } = await import(outboxUrl);
const replacements = new Map([
  ["next/server", moduleUrl("export const NextResponse = Response;")],
  ["../../../lib/mailer.mjs", outboxUrl],
]);
for (const file of ["read-json", "contact", "origin", "rate-limit"]) {
  const path = "../../../lib/" + file + ".mjs";
  replacements.set(path, new URL(path, route).href);
}
const source = (await readFile(route, "utf8")).replace(/from "([^"]+)"/g, (_, path) => {
  assert(replacements.has(path), "Unexpected dependency " + path);
  return "from " + JSON.stringify(replacements.get(path));
});
const { POST } = await import(moduleUrl(source));
const site = "https://quote.invalid";
const form = {
  name: "Test QA", email: "qa@example.invalid", message: "Demande de devis pour un chantier.",
  service: "chantiers", consent: true
};
const inbox = "inbox@example.invalid";
const cases = [
  ["disabled form", 503, { approved: false }],
  ["other origin", 403, { origin: "https://other.invalid" }],
  ["wrong content type", 415, { type: "text/plain" }],
  ["malformed JSON", 400, { raw: "{" }],
  ["oversized body", 413, { raw: "x".repeat(12001) }],
  ["no consent", 400, { fields: { consent: false } }],
  ["invalid service", 400, { fields: { service: "unknown" } }],
  ["no recipient", 503, { to: "" }],
  ["failed delivery", 502, { fields: { email: "fail@example.invalid" } }],
  ["valid quote", 201, {}],
];
for (const [label, status, opts] of cases) {
  test("POST contact / " + label, async t => {
    const env = { NEXT_PUBLIC_SITE_URL: site, CONTACT_TO_EMAIL: opts.to ?? inbox,
      PRIVACY_POLICY_APPROVED: String(opts.approved ?? true) };
    for (const [key, value] of Object.entries(env)) {
      const previous = process.env[key];
      t.after(() => {
        if (previous === undefined) delete process.env[key];
        else process.env[key] = previous;
      });
      process.env[key] = value;
    }
    const before = calls.length;
    const response = await POST(new Request(site + "/api/contact", {
      method: "POST", headers: { origin: opts.origin ?? site, "content-type": opts.type ?? "application/json" },
      body: opts.raw ?? JSON.stringify({ ...form, ...opts.fields }),
    }));
    assert.equal(response.status, status);
    assert.equal(calls.length - before, [502, 201].includes(status) ? 1 : 0);
    const result = await response.json();
    if (status === 201) {
      assert.deepEqual(result, { ok: true });
      assert.equal(calls.at(-1).to, inbox);
      assert.equal(calls.at(-1).replyTo, form.email);
      assert.ok(calls.at(-1).text.includes(form.message));
    } else {
      assert.equal(typeof result.error, "string");
      assert.equal(result.ok, undefined);
    }
  });
}
