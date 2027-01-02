import test from "node:test";
import assert from "node:assert/strict";
import { journalParams, journalPath, journalTime, validJournalPage } from "../lib/incident-journal.mjs";
import { activeShiftSnapshot } from "../lib/active-shifts.mjs";

const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const incidents = Array.from({ length: 30 }, (_, n) => ({
  id: id(30 - n), category: "safety", created_at: "2027-01-01T01:00:00Z",
  summary: "Synthetic observation number " + n
}));
const page = { incidents, next_after: id(1) };
const query = { category: "safety", path: [id(50), id(31)] };

const recent = { shifts: [], incidents, next_after: null, checkedAt: "2027-01-02T00:00:00.000Z" };

test("recent incidents and journal enforce the same minimal shape and UTC calendar", () => {
  const first = incidents[0];
  const both = (rows, expected) => {
    assert.equal(validJournalPage({ incidents: rows, next_after: null }, query), expected);
    const view = activeShiftSnapshot({ ...recent, incidents: rows }, []);
    if (expected) assert.deepEqual(view.incidents, rows);
    else assert.equal(view, null);
  };
  both(incidents, true);
  both([], true);
  both([{ ...first, created_at: "2028-02-29T23:59:59.999Z", summary: "🌍".repeat(4000) }], true);
  both([{ ...first, summary: "🌍".repeat(20) }], true);
  both([first, { ...first, id: first.id.toUpperCase() }], false);
  both([...incidents, { ...first, id: id(32) }], false);
  both([first, { ...incidents[1], created_at: "2027-01-01T01:00:00.001Z" }], false);
  for (const bad of [{ agent_sub: "extra" }, { latitude: null }, { tenant_id: "extra" },
    { summary: null }, { summary: "🌍".repeat(19) }, { summary: "x".repeat(4001) },
    { summary: first.summary + "\uDFFF" }, { summary: first.summary + "\0" },
    { summary: " " + first.summary }, { category: "unknown" }, { id: "" },
    { created_at: "2027-02-29T12:00:00.000Z" }, { created_at: "2027-02-01T24:00:00Z" },
    { created_at: "2027-02-01T01:00:00" }, { created_at: "2027-02-01" }]) {
    both([{ ...first, ...bad }], false);
  }
  assert.equal(activeShiftSnapshot({ ...recent, agent_sub: "extra" }, []), null);
  assert.equal(validJournalPage({ ...page, shifts: [] }, query), false);
});

test("journal rejects repeated or malformed boundaries even for empty pages", () => {
  const empty = { incidents: [], next_after: null };
  assert.equal(validJournalPage(page, { ...query, path: [id(1).toUpperCase()] }), false);
  for (const path of [null, ["bad"], [id(32), id(32).toUpperCase()]])
    assert.equal(validJournalPage(empty, { ...query, path }), false);
  assert.equal(validJournalPage(empty, { category: "unknown", path: [] }), false);
});

test("the journal URL contains only the selected category and last boundary", () => {
  const parse = raw => journalParams(new URLSearchParams(raw));
  assert.equal(journalPath({ category: "", path: [] }), "/api/supervision/incidents");
  assert.deepEqual(parse(""), { category: null, after: null, day: null });
  assert.deepEqual(parse(journalPath(query).split("?")[1]), { category: "safety", after: id(31), day: null });
  for (const bad of ["category=", "category=all", "category=other&category=safety", "tenant_id=x",
    "after=none", "after=", "after=" + id(1) + "&after=" + id(2), "agent_sub=x", "limit=999"])
    assert.equal(parse(bad), null);
});

test("an explicit Montreal date survives navigation and must be confirmed even for an empty page", () => {
  const day = "2024-02-29";
  const selected = { ...query, day };
  const parse = raw => journalParams(new URLSearchParams(raw));
  assert.deepEqual(parse(journalPath(selected).split("?")[1]), { category: "safety", day, after: id(31) });
  const empty = { incidents: [], next_after: null };
  assert.equal(validJournalPage({ ...empty, day }, selected), true);
  assert.equal(validJournalPage(empty, selected), false);
  assert.equal(validJournalPage({ ...empty, day: "2024-02-28" }, selected), false);
  assert.equal(validJournalPage({ ...empty, day }, query), false);
  for (const raw of ["day=", "day=2024-02-30", "day=0000-01-01", "day=2024-2-1",
    "day=2024-02-29T00:00:00Z", "day=" + day + "&%64ay=" + day]) assert.equal(parse(raw), null);
});

test("local midnights bracket 23 and 25 hours and repeated local clock times remain distinct", () => {
  for (const [day, start, end] of [
    ["2025-03-09", "2025-03-09T05:00:00Z", "2025-03-10T04:00:00Z"],
    ["2025-11-02", "2025-11-02T04:00:00Z", "2025-11-03T05:00:00Z"]
  ]) {
    for (const [time, expected] of [[Date.parse(start) - 1, false], [Date.parse(start), true],
      [Date.parse(end) - 1, true], [Date.parse(end), false]]) {
      const item = { ...incidents[0], created_at: new Date(time).toISOString() };
      assert.equal(validJournalPage({ day, incidents: [item], next_after: null }, { ...query, day }), expected);
    }
  }
  const day = "2025-11-02";
  const both = ["2025-11-02T06:30:00Z", "2025-11-02T05:30:00Z"].map((created_at, i) =>
    ({ ...incidents[i], created_at }));
  assert.equal(validJournalPage({ day, incidents: both, next_after: null }, { ...query, day }), true);
  assert.notEqual(journalTime(both[0].created_at), journalTime(both[1].created_at));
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
