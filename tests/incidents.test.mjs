import test from "node:test";
import assert from "node:assert/strict";
import { validIncident } from "../lib/incidents.mjs";
import { confirmedIncident, incidentParams, journalMatches, shiftJournalUrl, validShiftJournal } from "../lib/shift-incidents.mjs";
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

test("a journal lookup never puts draft text, category or previous boundaries in the URL", () => {
  const older = "5483b35e-115d-4040-b7de-acdcb15fb1ba";
  const after = "6483b35e-115d-4040-b7de-acdcb15fb1ba";
  const link = shiftJournalUrl(shiftId, [older, after]);
  assert.equal(link, "/api/agent/incidents?shiftId=" + shiftId + "&after=" + after);
  const parse = raw => incidentParams(new URLSearchParams(raw));
  assert.deepEqual(parse(link.split("?")[1]), { shiftId, after });
  assert.deepEqual(parse(""), { legacy: true });
  for (const value of ["after=" + after, "shiftId=", "shiftId=" + shiftId + "&after=",
    "shiftId=" + shiftId + "&shiftId=" + shiftId, "shiftId=" + shiftId + "&agent_sub=other"]) {
    assert.equal(parse(value), null);
  }
});

test("text comparison is local and depends on the submitted category and normalized text", () => {
  const submitted = validIncident({ ...draft, summary: " " + draft.summary + " ", shiftId });
  const item = { ...draft, id: "7483b35e-115d-4040-b7de-acdcb15fb1ba", created_at: "2027-01-01T10:00:00Z" };
  assert.equal(confirmedIncident({ ok: true, incident: item }), true);
  for (const incident of [null, {}, { id: item.id }, { ...item, id: "invalid" }, { ...item, created_at: "bad" }])
    assert.equal(confirmedIncident({ ok: true, incident }), false);
  assert.equal(journalMatches(item, submitted), true);
  assert.equal(journalMatches(item, null), false);
  assert.equal(journalMatches({ ...item, category: "access" }, submitted), false);
  assert.equal(journalMatches({ ...item, summary: draft.summary + " A" }, submitted), false);
  const page = { incidents: [item], next_after: null };
  assert.equal(validShiftJournal(page, []), true);
  assert.equal(validShiftJournal(page, [item.id]), false);
  assert.equal(validShiftJournal({ ...page, next_after: item.id }, []), false);
  assert.equal(validShiftJournal({ ...page, incidents: [item, item] }, []), false);
  assert.equal(validShiftJournal({ ...page, incidents: [{ ...item, created_at: null }] }, []), false);
});
