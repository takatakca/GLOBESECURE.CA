import test from "node:test";
import assert from "node:assert/strict";
import { reviewPage, scopeSupervisorEntries, timesheetTotals } from "../lib/timesheet-review.mjs";

const shift = (n, agent_sub) => Object.freeze({
  id: "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0"), agent_sub,
  started_at: "2024-03-10T06:00:00.000Z", stopped_at: "2024-03-10T07:15:00.000Z",
  hours: 1.25, review_status: "approved", review_version: "1",
});

test("agent choices preserve case, whitespace and Unicode spelling while suppressing exact duplicates", () => {
  const agents = ["Agent", "agent", " agent", "agent ", "équipe", "e\u0301quipe"];
  const rows = Object.freeze([...agents, "agent"].map((sub, i) => shift(i, sub)));
  const all = scopeSupervisorEntries(rows);
  assert.equal(all.missing, false);
  assert.deepEqual([...all.agents].sort(), [...agents].sort());
  assert.deepEqual(scopeSupervisorEntries(rows, ""), all);
  all.entries.forEach((row, i) => assert.equal(row, rows[i]));
  assert.equal(all.entries.length, rows.length);
  for (const sub of agents) {
    const selected = scopeSupervisorEntries(rows, sub);
    assert.equal(selected.missing, false);
    assert.deepEqual([...selected.agents].sort(), [...agents].sort());
    const expected = rows.filter(row => row.agent_sub === sub);
    assert.equal(selected.entries.length, expected.length);
    selected.entries.forEach((row, i) => assert.equal(row, expected[i]));
  }
});

test("a stale selection cannot silently show another agent after refresh", () => {
  const first = shift(1, "agent"), other = shift(2, "Agent");
  assert.deepEqual(scopeSupervisorEntries([first, other], "agent").entries, [first]);
  assert.deepEqual(scopeSupervisorEntries([other], "agent"), { agents: ["Agent"], entries: [], missing: true });
  assert.deepEqual(scopeSupervisorEntries([], "agent"), { agents: [], entries: [], missing: true });
  assert.deepEqual(scopeSupervisorEntries([]), { agents: [], entries: [], missing: false });
});

test("paging and totals use all 51 selected shifts and follow a changed decision on page two", () => {
  const selected = Array.from({ length: 51 }, (_, i) => shift(51 - i, "chosen"));
  const other = shift(52, "other");
  const rows = Object.freeze([other, ...selected]);
  const original = scopeSupervisorEntries(rows, "chosen").entries;
  const second = reviewPage(original, "approved", 2);
  assert.equal(second.total, 51);
  assert.equal(second.pages, 2);
  assert.equal(second.entries[0], selected[50]);
  assert.deepEqual(timesheetTotals(original), { all: 6375, approved: 6375, revoked: 0, unreviewed: 0 });

  const revoked = Object.freeze({ ...selected[50], review_status: "revoked", review_version: "2" });
  const current = scopeSupervisorEntries([...rows.slice(0, -1), revoked], "chosen").entries;
  const approved = reviewPage(current, "approved", 2);
  assert.deepEqual(approved.counts, { all: 51, approved: 50, revoked: 1, unreviewed: 0 });
  assert.equal(approved.page, 1);
  assert.equal(approved.total, 50);
  assert.equal(reviewPage(current, "revoked").entries[0], revoked);
  assert.deepEqual(timesheetTotals(current), { all: 6375, approved: 6250, revoked: 125, unreviewed: 0 });
  assert.equal(original[50].review_status, "approved");
});

test("invalid rows, oversized reports and malformed selectors cannot broaden the selection", () => {
  const rows = Array.from({ length: 2000 }, (_, i) => shift(i, "agent"));
  assert.equal(scopeSupervisorEntries(rows).entries.length, 2000);
  for (const invalid of [null, {}, "text", [...rows, shift(2000, "other")], [null], [{}]]) {
    assert.equal(scopeSupervisorEntries(invalid), null);
  }
  for (const invalid of [null, 1, false, ["agent"], {}, " ", "\t\n"]) {
    assert.equal(scopeSupervisorEntries(rows, invalid), null);
    assert.equal(scopeSupervisorEntries([rows[0], shift(1, invalid)], "agent"), null);
  }
  assert.equal(scopeSupervisorEntries([shift(1, "")]), null);
});
