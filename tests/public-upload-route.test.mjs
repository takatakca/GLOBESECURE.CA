import test from "node:test";
import assert from "node:assert/strict";
import { loadPublicRoute, withPublicEnv } from "./helpers/public-route.mjs";

const origin = "https://upload.invalid";
const headers = new Headers({ origin, "Content-Type": "application/json" });
const validBody = route => JSON.stringify({
  name: "Test de formulaire", email: "test@example.invalid", consent: true, website: "",
  message: "Demande de renseignements pour un projet fictif.",
  ...(route === "contact" ? { service: "chantiers" } : { interest: "supervision" })
});

for (const route of ["contact", "careers"]) {
  test(route + " rejects ambiguous media declarations before accepting an explicit correction", async t => {
    withPublicEnv(t, {
      PRIVACY_POLICY_APPROVED: "true", NEXT_PUBLIC_SITE_URL: origin,
      GLOBESECURE_TRUST_PROXY_HEADERS: "false", CONTACT_TO_EMAIL: "test@example.invalid",
      CAREERS_TO_EMAIL: "test@example.invalid"
    });
    const { POST, calls } = await loadPublicRoute(route);
    const post = fields => POST(new Request(origin + "/api/" + route, {
      method: "POST", headers: [["Origin", origin], ...fields], body: validBody(route)
    }));
    const json = ["Content-Type", "application/json"];
    for (const fields of [
      [json, json],
      [["Content-Type", "application/json; charset=utf-8; charset=latin1"]],
      [["Content-Type", "application/json; extra=private-test-value"]],
      [json, ["Content-Encoding", "gzip"]],
      [json, ["Content-Encoding", "identity"], ["Content-Encoding", "identity"]]
    ]) {
      const response = await post(fields);
      assert.equal(response.status, 415);
      const body = await response.json();
      assert.deepEqual(Object.keys(body), ["error"]);
      assert.doesNotMatch(body.error, /private-test-value|example\.invalid/);
      assert.equal(calls.length, 0);
    }
    const accepted = await post([
      ["Content-Type", 'Application/JSON; Charset="UTF-8"'], ["Content-Encoding", "Identity"]
    ]);
    assert.equal(accepted.status, 201);
    assert.deepEqual(await accepted.json(), { ok: true });
    assert.equal(calls.length, 1);
  });

  for (const cause of ["deadline", "disconnect"]) {
    test(route + " ignores a valid late upload after " + cause, async t => {
      withPublicEnv(t, {
        PRIVACY_POLICY_APPROVED: "true", NEXT_PUBLIC_SITE_URL: origin,
        GLOBESECURE_TRUST_PROXY_HEADERS: "false", CONTACT_TO_EMAIL: "test@example.invalid",
        CAREERS_TO_EMAIL: "test@example.invalid"
      });
      const { POST, calls } = await loadPublicRoute(route);
      t.mock.timers.enable({ apis: ["setTimeout"] });
      const sender = new AbortController();
      const waiting = Promise.withResolvers();
      const late = Promise.withResolvers();
      let reads = 0, cancelled = 0, released = 0;
      const reader = {
        read() {
          reads++;
          if (reads > 1) return Promise.resolve({ done: true });
          waiting.resolve();
          return late.promise;
        },
        cancel() { cancelled++; return new Promise(() => {}); },
        releaseLock() { released++; }
      };
      const pending = POST({ headers, body: { getReader: () => reader }, signal: sender.signal });
      await waiting.promise;
      t.mock.timers.tick(14999);
      assert.equal(cancelled, 0);
      if (cause === "deadline") t.mock.timers.tick(1);
      else sender.abort(new Error("private-test-value"));
      const response = await pending;
      assert.equal(response.status, 408);
      assert.deepEqual(await response.json(), { error: "Réception de la demande interrompue." });
      assert.equal(cancelled, 1);
      assert.equal(released, 1);
      assert.equal(calls.length, 0);

      late.resolve({ done: false, value: new TextEncoder().encode(validBody(route)) });
      await late.promise;
      assert.equal(reads, 1, "an abandoned reader must not pull another chunk");
      assert.equal(calls.length, 0);
      const fresh = await POST(new Request(origin + "/api/" + route, {
        method: "POST", headers, body: validBody(route)
      }));
      assert.equal(fresh.status, 201);
      assert.equal(calls.length, 1, "only the fresh explicit request reaches the in-memory outbox");
    });
  }
}

const site = "https://forms.invalid";

for (const route of ["contact", "careers"]) {
  test("POST " + route + " refuses partial uploads and checks the UTF-8 byte count before delivery", async t => {
    const { POST, calls } = await loadPublicRoute(route);
    const inbox = route + "@example.invalid";
    withPublicEnv(t, {
      NEXT_PUBLIC_SITE_URL: site, PRIVACY_POLICY_APPROVED: "true", GLOBESECURE_TRUST_PROXY_HEADERS: "false",
      [route === "contact" ? "CONTACT_TO_EMAIL" : "CAREERS_TO_EMAIL"]: inbox
    });
    const body = JSON.stringify({
      name: "Formulaire test", email: "form@example.invalid", website: "", consent: true,
      message: "Demande fictive pour un événement à Montréal.",
      ...(route === "contact" ? { service: "alarmes" } : { interest: "agent" })
    });
    const bytes = new TextEncoder().encode(body).byteLength;
    assert.ok(bytes > body.length);
    const post = headers => POST(new Request(site + "/api/" + route, {
      method: "POST", body, headers: { origin: site, "Content-Type": "application/json", ...headers }
    }));
    for (const headers of [
      { "Content-Range": "" },
      { "Content-Range": "bytes 0-" + (bytes - 1) + "/" + (bytes + 1) },
      { "Content-Length": String(body.length) },
      { "Content-Length": String(bytes + 1) }
    ]) {
      const refused = await post(headers);
      assert.equal(refused.status, 400, JSON.stringify(headers));
      assert.deepEqual(calls, []);
    }
    const accepted = await post({ "Content-Length": String(bytes) });
    assert.equal(accepted.status, 201);
    assert.deepEqual(await accepted.json(), { ok: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].to, inbox);
  });
}
