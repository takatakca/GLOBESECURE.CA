import test from "node:test";
import assert from "node:assert/strict";
import { journalParams, journalPath, validJournalPage } from "../lib/incident-journal.mjs";

const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const incidents = Array.from({ length: 30 }, (_, n) => ({
  id: id(30 - n), category: "safety", created_at: "2027-01-01T01:00:00Z",
  summary: "Synthetic observation number " + n
}));
const page = { incidents, next_after: id(1) };
const query = { category: "safety", path: [id(50), id(31)] };

test("the journal URL contains only the selected category and last boundary", () => {
  const parse = raw => journalParams(new URLSearchParams(raw));
  assert.equal(journalPath({ category: "", path: [] }), "/api/supervision/incidents");
  assert.deepEqual(parse(""), { category: null, after: null });
  assert.deepEqual(parse(journalPath(query).split("?")[1]), { category: "safety", after: id(31) });
  for (const bad of ["category=", "category=all", "category=other&category=safety", "tenant_id=x",
    "after=none", "after=", "after=" + id(1) + "&after=" + id(2), "agent_sub=x", "limit=999"])
    assert.equal(parse(bad), null);
});

test("internal results must match the page and category that requested them", () => {
  assert.equal(validJournalPage(page, query), true);
  assert.equal(validJournalPage({ incidents: [], next_after: null }, query), true);
  assert.equal(validJournalPage(page, { ...query, path: [id(1)] }), false);
  assert.equal(validJournalPage(page, { ...query, category: "access" }), false);
  assert.equal(validJournalPage({ ...page, next_after: id(2) }, query), false);
  const first = incidents[0];
  for (const invalid of [null, [], [first,first], [null], [{ ...first, summary: "" }],
    [{ ...first, created_at: "unknown" }], [first,{ ...incidents[1], created_at: "2027-01-02T01:00:00Z" }],
    [...incidents,{ ...first, id: id(40) }]])
    assert.equal(validJournalPage({ incidents: invalid, next_after: null }, query), false);
});
