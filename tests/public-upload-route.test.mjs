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
