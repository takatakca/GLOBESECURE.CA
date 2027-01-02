import test from "node:test";
import assert from "node:assert/strict";
import { validIncident } from "../lib/incidents.mjs";
import { incidentParams, journalMatches, shiftJournalUrl, validShiftJournal } from "../lib/shift-incidents.mjs";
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

const older = "4483b35e-115d-4040-b7de-acdcb15fb1ba";
const after = "6483b35e-115d-4040-b7de-acdcb15fb1ba";
const item = { ...draft, id: "7483b35e-115d-8040-b7de-acdcb15fb1ba", created_at: "2028-02-29T10:00:00.123Z" };
const page = { shiftId, after: null, incidents: [item], next_after: null };

test("a journal lookup never puts draft text, category or previous boundaries in the URL", () => {
  assert.equal(shiftJournalUrl(shiftId, []), "/api/agent/incidents?shiftId=" + shiftId);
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
  assert.equal(journalMatches(item, submitted), true);
  assert.equal(journalMatches(item, null), false);
  assert.equal(journalMatches({ ...item, category: "access" }, submitted), false);
  assert.equal(journalMatches({ ...item, summary: draft.summary + " A" }, submitted), false);
});

test("invalid shifts and malformed or repeated anchors cannot request or validate a page", () => {
  for (const id of [null, "", [shiftId], " " + shiftId]) {
    assert.equal(shiftJournalUrl(id, []), null);
    assert.equal(validShiftJournal({ ...page, shiftId: id }, id, []), false);
  }
  for (const path of [null, after, [null], ["bad", after], [after, after], [older, older.toUpperCase(), after]]) {
    assert.equal(shiftJournalUrl(shiftId, path), null);
    const boundary = Array.isArray(path) ? path.at(-1) : null;
    assert.equal(validShiftJournal({ ...page, after: boundary }, shiftId, path), false);
  }
});

test("a scoped journal echoes the exact shift and last anchor and excludes every earlier anchor", () => {
  assert.equal(validShiftJournal(page, shiftId, []), true);
  assert.equal(validShiftJournal({ ...page, incidents: [] }, shiftId, []), true);
  const path = [older, after];
  const next = { ...page, after };
  assert.equal(validShiftJournal(next, shiftId, path), true);
  assert.equal(validShiftJournal(next, shiftId, []), false);
  for (const patch of [{ shiftId: older }, { shiftId: shiftId.toUpperCase() }, { after: older },
    { after: after.toUpperCase() }, { after: null }, { agent_sub: "extra" }]) {
    assert.equal(validShiftJournal({ ...next, ...patch }, shiftId, path), false);
  }
  for (const field of Object.keys(page)) {
    const incomplete = { ...page };
    delete incomplete[field];
    assert.equal(validShiftJournal(incomplete, shiftId, []), false);
  }
  for (const id of [older, after, older.toUpperCase(), after.toUpperCase()]) {
    assert.equal(validShiftJournal({ ...next, incidents: [{ ...item, id }] }, shiftId, path), false);
  }
});

test("the journal accepts only normalized public incident rows and canonical UTC timestamps", () => {
  for (const patch of [{ id: "bad" }, { category: "invalid" }, { summary: "Court" },
    { summary: " " + draft.summary }, { summary: "x".repeat(4001) }, { shiftId }, { agent_sub: "extra" },
    { created_at: null }, { created_at: "2027-02-29T10:00:00.123Z" }, { created_at: "2028-02-29T10:00:00Z" },
    { created_at: "2028-02-29T10:00:00.123+00:00" }]) {
    assert.equal(validShiftJournal({ ...page, incidents: [{ ...item, ...patch }] }, shiftId, []), false);
  }
});

test("newest first permits tied milliseconds but rejects duplicates and invalid continuations", () => {
  const incidents = Array.from({ length: 20 }, (_, n) => ({
    ...item, id: "aaaaaaaa-0000-8000-9000-" + String(n).padStart(12, "0")
  }));
  const last = incidents.at(-1).id;
  const check = (rows, next_after = null) => validShiftJournal({ ...page, incidents: rows, next_after }, shiftId, []);
  assert.equal(check(incidents), true);
  assert.equal(check(incidents, last), true);
  assert.equal(check(incidents, incidents[0].id), false);
  assert.equal(check(incidents.slice(1), last), false);
  assert.equal(check([...incidents, item]), false);
  assert.equal(check([item, item]), false);
  assert.equal(check([item, { ...item, id: item.id.toUpperCase() }]), false);
  const earlier = { ...incidents[0], created_at: "2028-02-29T10:00:00.122Z" };
  assert.equal(check([item, earlier]), true);
  assert.equal(check([earlier, item]), false);
});
