import test from "node:test";
import assert from "node:assert/strict";
import { categories } from "../lib/incidents.mjs";
import { pendingPage, pendingQuery, validPendingPage } from "../lib/pending-reports.mjs";

const parse = query => pendingQuery(new URLSearchParams(query));
const cursor = "a23e4567-e89b-42d3-a456-426614174000";
const item = {
  id: "123e4567-e89b-42d3-a456-426614174001", category: "safety",
  created_at: "2026-03-09T03:59:59.999Z", summary: "Observation à vérifier avant publication."
};

test("day and category are independent and combine with a normalized cursor", () => {
  for (const day of ["0001-01-01", "2000-02-29", "2028-02-29", "9999-12-31"]) {
    assert.deepEqual(parse({ day }), { cursor: null, day, category: null });
  }
  const day = "2026-03-08";
  for (const category of categories) {
    assert.deepEqual(parse({ category }), { cursor: null, day: null, category });
    assert.deepEqual(parse({ category, cursor: cursor.toUpperCase(), day }), { cursor, day, category });
  }
});

test("unknown, repeated or malformed filters cannot silently widen the queue", () => {
  for (const day of ["", "0000-01-01", "1900-02-29", "2026-02-29", "2026-04-31",
    "2026-3-08", "2026-03-08 ", "2026-03-08T00:00:00Z", "10000-01-01"]) {
    assert.equal(parse({ cursor, category: "access", day }), null, day);
  }
  for (const category of ["", "all", "Safety", "safety ", "unknown"]) {
    assert.equal(parse({ category, day: "2026-03-08" }), null, category);
  }
  for (const query of ["day=2026-03-08&%64ay=2026-03-08", "category=safety&category=access",
    "category=safety&%63ategory=safety", "day=2026-03-08&limit=10", "category=safety&Day=2026-03-08"]) {
    assert.equal(parse(query), null, query);
  }
});

test("even an empty page identifies its exact filters and cursor", () => {
  for (const filters of [{ day: "2026-03-08" }, { category: "safety" }, { day: "2026-03-08", category: "safety" }]) {
    for (const rows of [[], [item]]) {
      const page = pendingPage(rows, cursor, filters);
      assert.deepEqual(page, { cursor, day: null, category: null, ...filters, incidents: rows, nextCursor: null });
      assert.equal(validPendingPage(page, cursor, filters), true);
      assert.equal(validPendingPage(page, cursor), false);
      assert.equal(validPendingPage(page, null, filters), false);
      assert.equal(validPendingPage({ ...page, category: "access" }, cursor, filters), false);
      assert.equal(validPendingPage({ ...page, day: "2026-03-09" }, cursor, filters), false);
    }
  }
  const filters = { category: "safety", day: "2026-03-08" };
  const wrong = { ...item, id: "123e4567-e89b-42d3-a456-426614174002", category: "access" };
  assert.equal(validPendingPage(pendingPage([item, wrong], cursor, filters), cursor, filters), false);
});

for (const [day, first, until, transitions] of [
  ["2026-03-08", "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z",
    ["2026-03-08T06:59:59.999Z", "2026-03-08T07:00:00.000Z"]],
  ["2026-11-01", "2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z",
    ["2026-11-01T05:30:00.000Z", "2026-11-01T06:30:00.000Z"]]
]) {
  test(day + " includes exactly the Montréal day between consecutive local midnights", () => {
    const filters = { day, category: item.category };
    const before = stamp => new Date(Date.parse(stamp) - 1).toISOString();
    const valid = created_at => validPendingPage(pendingPage([{ ...item, created_at }], null, filters), null, filters);
    for (const stamp of [first, ...transitions, before(until)]) assert.equal(valid(stamp), true, stamp);
    for (const stamp of [before(first), until]) assert.equal(valid(stamp), false, stamp);
  });
}
