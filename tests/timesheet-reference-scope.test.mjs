import test from "node:test";
import assert from "node:assert/strict";
import { findShiftPage, reviewPage, supervisorShiftView } from "../lib/timesheet-review.mjs";

function shift(n, hour, review_status = "approved", agent_sub = "agent") {
  const at = offset => new Date(Date.UTC(2024, 0, 1, hour + offset)).toISOString();
  return Object.freeze({
    id: "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0"), agent_sub,
    started_at: at(0), stopped_at: at(1), hours: 1, review_status,
    review_version: review_status === "approved" ? "1" : "2"
  });
}

function expectMatch(entries, filter, row, page, index) {
  for (const reference of [row.id, row.id.toUpperCase()]) {
    const result = findShiftPage(entries, filter, reference);
    assert.deepEqual(result, { kind: "found", page, index, row });
    assert.equal(result.row, row);
    assert.equal(reviewPage(entries, filter, page).entries[index], row);
  }
}

test("the same reference has a different position after filtering by review status", () => {
  const entries = Object.freeze(Array.from({ length: 104 }, (_, i) =>
    shift(i, 103 - i, i % 2 ? "revoked" : "approved")));
  const target = entries[102];
  expectMatch(entries, "all", target, 3, 2);
  expectMatch(entries, "approved", target, 2, 1);
  assert.deepEqual(findShiftPage(entries, "revoked", target.id), { kind: "missing" });
});

test("the last of 2,000 approved shifts remains addressable on page forty", () => {
  const entries = Object.freeze(Array.from({ length: 2000 }, (_, i) => shift(i, 1999 - i)));
  expectMatch(entries, "approved", entries.at(-1), 40, 49);
});

test("a reference cannot widen the selected agent, overlap or status scope", () => {
  const single = shift(1, 3);
  const other = shift(2, 2, "approved", "Agent");
  const partner = shift(3, 2, "revoked");
  const target = shift(4, 2);
  const entries = Object.freeze([single, other, partner, target]);
  const selected = supervisorShiftView(entries, "agent").rows;
  expectMatch(selected, "approved", target, 1, 1);
  assert.deepEqual(findShiftPage(selected, "all", other.id), { kind: "missing" });

  const overlaps = supervisorShiftView(entries, "agent", true).rows;
  expectMatch(overlaps, "approved", target, 1, 0);
  for (const excluded of [single, other, partner]) {
    assert.deepEqual(findShiftPage(overlaps, "approved", excluded.id), { kind: "missing" });
  }
  assert.deepEqual(overlaps, [partner, target]);
  assert.deepEqual(selected, [single, partner, target]);
});
