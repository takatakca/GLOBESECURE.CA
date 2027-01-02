import test from "node:test";
import assert from "node:assert/strict";
import { AgentAccessError, shiftRequest } from "../lib/shift-request.mjs";
import { CONSENT_VERSION as consentVersion } from "../lib/shifts.mjs";
import { submitIncident } from "../lib/incident-submit.mjs";
import { lookupIncident } from "../lib/incident-lookup.mjs";
import { readIncidentJournal } from "../lib/incident-exchange.mjs";

const shiftId = "aaa00000-1111-4000-9000-111111111111";
const position = { latitude: 0, longitude: 0, accuracy: 10 };
const draft = {
  shiftId, attemptId: "bbb00000-1111-4000-9000-111111111111",
  category: "safety", summary: "Une porte temporairement bloquée."
};
const marker = "private-server-detail";

const shifts = [
  ["shifts", undefined],
  ["shifts", { action: "start", consent: true, consentVersion, position }],
  ["shifts", { action: "stop", shiftId }],
  ["consent", { action: "grant", consent: true, consentVersion, shiftId }],
  ["consent", { action: "revoke", shiftId }],
  ["position", { shiftId, position }]
].map(([route, body]) => ({
  name: route + " " + (body?.action ?? (body ? "POST" : "GET")),
  run: options => shiftRequest(route, options.signal, body, options),
  throws: true
}));
const incidents = [
  { name: "incident submission", run: options => submitIncident(draft, options) },
  { name: "incident receipt", run: options => lookupIncident(draft, options) },
  { name: "incident journal", run: options => readIncidentJournal(shiftId, [], options) }
];

async function expectOutcome(result, throws, denied) {
  if (!throws) return assert.equal(await result, denied ? "denied" : "unknown");
  await assert.rejects(result, error => {
    assert.ok(error instanceof Error);
    assert.equal(error instanceof AgentAccessError, denied);
    assert.match(error.message, /\S/);
    assert.ok(!error.message.includes(marker));
    assert.ok(!JSON.stringify(error).includes(marker));
    return true;
  });
}

for (const { name, run, throws } of [...shifts, ...incidents]) {
  test(name + " recognizes only current, direct access denials without reading or retrying", async () => {
    for (const status of [401, 403]) {
      for (const mode of ["direct", "redirected", "cancelled"]) {
        const owner = new AbortController();
        const response = Response.json({ error: marker }, { status, statusText: marker });
        if (mode === "redirected") Object.defineProperty(response, "redirected", { value: true });
        const late = Promise.withResolvers();
        const calls = [];
        const timers = new Map();
        const result = run({
          signal: owner.signal,
          clock: {
            setTimeout(fn) { timers.set(0, fn); return 0; },
            clearTimeout(id) { timers.delete(id); }
          },
          request(_, options) {
            calls.push(options);
            return mode === "cancelled" ? late.promise : response;
          }
        });
        if (mode === "cancelled") {
          owner.abort();
          assert.equal(calls[0].signal.aborted, true);
          late.resolve(response);
        }
        await expectOutcome(result, throws, mode === "direct");
        assert.equal(response.bodyUsed, false);
        assert.equal(calls.length, 1);
        assert.equal(timers.size, 0);
      }
    }
  });
}
