import test from "node:test";
import assert from "node:assert/strict";
import { overlappingShifts, reviewPage } from "../lib/timesheet-review.mjs";

const hour = 3600000;
const instant = ms => new Date(Date.UTC(2027, 0, 1, 23) + ms).toISOString();
function shift(n, start, end, agent_sub = "agent", review_status = "unreviewed") {
  return Object.freeze({
    id: "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0"), agent_sub,
    started_at: instant(start), stopped_at: instant(end),
    hours: Math.round((end - start) / 36000) / 100, review_status,
    review_version: { unreviewed: "0", approved: "1", revoked: "2" }[review_status]
  });
}

test("touching shifts and empty intervals do not overlap, but one millisecond counts", () => {
  const first = shift(1, 0, hour, "agent", "approved");
  const second = shift(2, hour, 2 * hour, "agent", "revoked");
  const empty = shift(3, hour / 2, hour / 2);
  assert.deepEqual(overlappingShifts([]), new Map());
  assert.deepEqual(overlappingShifts(Object.freeze([second, empty, first])), new Map());
  const extended = shift(1, 0, hour + 1, "agent", "approved");
  const matches = overlappingShifts(Object.freeze([second, empty, extended]));
  assert.equal(matches.size, 2);
  assert.equal(matches.get(extended.id), second);
  assert.equal(matches.get(second.id), extended);
});

test("identical hours require the exact same agent identity regardless of review state", () => {
  const subjects = ["agent", "Agent", " agent", "agent ", "équipe", "e\u0301quipe"];
  const rows = subjects.map((subject, i) => shift(i, 0, hour, subject));
  const other = shift(7, 0, hour, "agent", "approved");
  const matches = overlappingShifts(Object.freeze([...rows, other]));
  assert.equal(matches.size, 2);
  assert.equal(matches.get(rows[0].id), other);
  assert.equal(matches.get(other.id), rows[0]);
});

test("nested and chained shifts each point to one actual overlapping row", () => {
  const rows = Object.freeze([
    shift(6, 8 * hour, 9 * hour), shift(5, 6 * hour, 8 * hour),
    shift(4, 4 * hour, 7 * hour), shift(3, 3 * hour, 4 * hour),
    shift(2, hour, 2 * hour), shift(1, 0, 5 * hour)
  ]);
  const matches = overlappingShifts(rows);
  assert.equal(matches.size, 5);
  assert.equal(matches.has(rows[0].id), false);
  for (const row of rows.slice(1)) {
    const other = matches.get(row.id);
    assert.ok(rows.includes(other));
    assert.notEqual(other, row);
    assert.ok(row.started_at < other.stopped_at && other.started_at < row.stopped_at);
  }
});

test("all 2,000 shifts are checked before paging, including pairs spanning consecutive pages", () => {
  const rows = Object.freeze(Array.from({ length: 2000 }, (_, i) => {
    const start = (1999 - i) * hour;
    const overlapsPrevious = (i > 0 && i % 50 === 0) || i === 1999;
    return shift(i, start, start + hour + (overlapsPrevious ? 1 : 0));
  }));
  const matches = overlappingShifts(rows);
  assert.equal(matches.size, 80);
  for (let page = 1; page < 40; page++) {
    const last = reviewPage(rows, "all", page).entries.at(-1);
    const next = reviewPage(rows, "all", page + 1).entries[0];
    assert.equal(matches.get(last.id), next);
    assert.equal(matches.get(next.id), last);
  }
  assert.equal(matches.get(rows[1999].id), rows[1998]);
  assert.equal(matches.get(rows[1998].id), rows[1999]);
});
