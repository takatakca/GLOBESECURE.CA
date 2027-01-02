import test from "node:test";
import assert from "node:assert/strict";
import { validIncident } from "../lib/incidents.mjs";
test("accepts a structured incident", () => assert.deepEqual(validIncident({ category: "access", summary: "Accès temporairement bloqué pendant l'événement." }), { category: "access", summary: "Accès temporairement bloqué pendant l'événement." }));
test("rejects unapproved categories", () => assert.equal(validIncident({ category: "other_sql", summary: "Accès temporairement bloqué pendant l'événement." }), null));
test("rejects empty and excessive incident", () => { assert.equal(validIncident({ category: "access", summary: "Court" }), null); assert.equal(validIncident({ category: "access", summary: "x".repeat(4001) }), null); });

const shiftId = "5483b35e-115d-4040-b7de-acdcb15fb1ba";
const draft = { category: "safety", summary: "Accès au local temporairement fermé." };

test("incident keeps its shift reference and takes no agent or organization from the browser", () => {
  const raw = { ...draft, summary: " " + draft.summary + " ", shiftId, tenant_id: "other", agent_sub: "other" };
  assert.deepEqual(validIncident(raw), { ...draft, shiftId });
});

test("only an omitted reference can use the legacy active-shift path", () => {
  assert.deepEqual(validIncident(draft), draft);
  for (const invalid of [null, undefined, "", " " + shiftId, shiftId.slice(1), 7, [shiftId], { id: shiftId }]) {
    assert.equal(validIncident({ ...draft, shiftId: invalid }), null);
  }
});
