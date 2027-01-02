import test from "node:test";
import assert from "node:assert/strict";
import { validIncident } from "../lib/incidents.mjs";
import { incidentAttemptId } from "../lib/incident-attempt.mjs";
import { prepareIncident } from "../lib/shift-incidents.mjs";
import { validPublication } from "../lib/reports.mjs";

const shiftId = "aaa00000-1111-4000-9000-111111111111";
const first = "bbb00000-1111-4000-9000-111111111111";
const second = "ccc00000-1111-4000-9000-111111111111";
const draft = { shiftId, category: "safety", summary: "A synthetic note about a gate." };

test("a supplied attempt must belong to a specific shift and be a UUIDv4", () => {
  for (const attemptId of [undefined, null, 2, [first], first.replace("-4000-", "-8000-"), " " + first]) {
    assert.equal(validIncident({ ...draft, attemptId }), null);
  }
  assert.equal(validIncident({ category: draft.category, summary: draft.summary, attemptId: first }), null);
  assert.deepEqual(validIncident({ ...draft, attemptId: first.toUpperCase() }), { ...draft, attemptId: first });
  assert.deepEqual(validIncident(draft), draft);
});

test("a manual retry reuses the key only for the same normalized incident", () => {
  const attempt = prepareIncident(draft, null, () => first);
  const normalized = validIncident({ ...draft, summary: " " + draft.summary + " " });
  assert.equal(prepareIncident(normalized, attempt, () => assert.fail("unexpected new attempt")), attempt);
  for (const change of [{ category: "other" }, { summary: draft.summary + " More" }, { shiftId: first }]) {
    assert.equal(prepareIncident({ ...draft, ...change }, attempt, () => second).attemptId, second);
  }
  assert.equal(prepareIncident(draft, null, () => second).attemptId, second);
  assert.equal(prepareIncident(draft, null, () => null), null);
});

test("the server scopes the receipt and existing report selection accepts its UUID", () => {
  const session = { tenant: "org", sub: "agent" };
  const incidentId = incidentAttemptId(session, shiftId, first);
  assert.match(incidentId, /^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.equal(incidentAttemptId(session, shiftId.toUpperCase(), first.toUpperCase()), incidentId);
  assert.notEqual(incidentAttemptId({ ...session, tenant: "peer" }, shiftId, first), incidentId);
  assert.notEqual(incidentAttemptId({ ...session, sub: "peer" }, shiftId, first), incidentId);
  assert.notEqual(incidentAttemptId(session, second, first), incidentId);
  assert.notEqual(incidentAttemptId(session, shiftId, second), incidentId);
  assert.ok(validPublication({ incidentId, reviewed: true, title: "Reviewed", body: "x".repeat(40) }));
});
