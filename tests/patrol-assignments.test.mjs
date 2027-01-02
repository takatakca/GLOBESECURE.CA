import test from "node:test";
import assert from "node:assert/strict";
import { parseDirectoryQuery } from "../lib/patrol-directory.mjs";
import { patrolAssignmentPage, validPatrolAssignments } from "../lib/patrol-assignments.mjs";

const id = n => "ac2931ff-f7b4-4627-83c2-" + String(n).padStart(12, "0");
const now = Date.parse("2027-11-07T06:00:00.000Z");
const row = n => ({
  id: id(n), agent_sub: "agent", title: "Quart de nuit", site_id: id(999), site_name: "Site test",
  starts_at: "2027-11-07T05:50:00.000Z", ends_at: "2027-11-07T06:10:00.000Z", revision: "0",
});
const valid = (data, path = []) => validPatrolAssignments(data, path, now);
const first = { assignments: [row(1)], after: null, next_after: null };

test("the assignment view accepts only one optional cursor and no site selector", () => {
  const parse = query => parseDirectoryQuery(new URLSearchParams(query));
  const view = "assignments";
  const after = id(200);
  assert.deepEqual(parse({ view }), { view, siteId: null, after: null });
  assert.deepEqual(parse({ after, view }), { view, siteId: null, after });
  for (const extra of [
    "after=", "after=unknown", "siteId=", "siteId=" + id(999), "tenant_id=other", "limit=200",
    "%76iew=assignments", "view=visits", "after=" + after + "&%61fter=" + after,
  ]) assert.equal(parse("view=assignments&" + extra), null, extra);
});

test("the 201st tied assignment signals another page and appears exactly once on that page", () => {
  const rows = Array.from({ length: 201 }, (_, i) => row(i + 1));
  for (const length of [0, 1, 199, 200]) {
    const assignments = rows.slice(0, length);
    const page = patrolAssignmentPage(assignments, null);
    assert.deepEqual(page, { assignments, after: null, next_after: null });
    assert.equal(valid(page), true);
  }
  const page = patrolAssignmentPage(rows, null);
  assert.deepEqual(page, { assignments: rows.slice(0, 200), after: null, next_after: id(200) });
  assert.equal(valid(page), true);
  const last = patrolAssignmentPage(rows.slice(200), page.next_after);
  assert.deepEqual(last, { assignments: [row(201)], after: id(200), next_after: null });
  assert.equal(valid(last, [id(200)]), true);
  for (const next_after of [id(199), id(201), "bad"]) assert.equal(valid({ ...page, next_after }), false);
  assert.equal(valid({ ...page, assignments: rows, next_after: null }), false);
});

test("later pages must match their request and never return an earlier anchor", () => {
  const path = [id(200), id(400)];
  const page = { assignments: [row(401)], after: id(400), next_after: null };
  assert.equal(valid(page, path), true);
  assert.equal(valid(page), false);
  assert.equal(valid(page, [id(400).toUpperCase(), id(400)]), false);
  assert.equal(valid(page, ["bad", id(400)]), false);
  for (const change of [
    { after: null }, { after: id(200) }, { assignments: [] }, { assignments: [row(400)] },
    { assignments: [{ ...row(200), id: id(200).toUpperCase() }] },
    { assignments: [row(200)] }, { assignments: [row(401), row(401)] }, { next_after: id(401) },
  ]) assert.equal(valid({ ...page, ...change }, path), false);
});

test("only serialized public assignment fields belong in the picker", () => {
  assert.equal(valid(first), true);
  for (const data of [null, [], { ...first, tenant_id: "other" }, { ...first, assignments: null },
    { ...first, assignments: [null] }, { assignments: [row(1)], next_after: null }]) {
    assert.equal(valid(data), false);
  }
  for (const key of Object.keys(row(1))) {
    const partial = row(1);
    delete partial[key];
    assert.equal(valid({ ...first, assignments: [partial] }), false, key);
  }
  for (const change of [
    { id: "missing" }, { site_id: null }, { site_id: "bad" }, { title: "" }, { site_name: " " },
    { agent_sub: null }, { status: "scheduled" }, { assignment_version: "0" },
  ]) assert.equal(valid({ ...first, assignments: [{ ...row(1), ...change }] }), false);
});

test("each picker row requires a canonical nonnegative bigint revision string", () => {
  const check = revision => valid({ ...first, assignments: [row(1), { ...row(2), revision }] });
  for (const revision of ["0", "1", "9007199254740993", "9223372036854775807"]) {
    assert.equal(check(revision), true, revision);
  }
  for (const revision of [
    undefined, null, 0, 1, ["1"], "", "-1", "+1", "00", "01", "1.0", "1e2", " 1", "1 ",
    "9223372036854775808", "10000000000000000000",
  ]) assert.equal(check(revision), false, String(revision));
});

test("the shift must still be open or upcoming and last at most sixteen elapsed hours", () => {
  const check = change => valid({ ...first, assignments: [{ ...row(1), ...change }] });
  const later = { ...row(2), starts_at: "2027-11-07T06:05:00.000Z" };
  assert.equal(valid({ ...first, assignments: [row(1), later] }), true);
  assert.equal(valid({ ...first, assignments: [later, row(1)] }), false);
  assert.equal(check({ ends_at: "2027-11-07T06:00:00.001Z" }), true);
  assert.equal(check({ starts_at: "2027-11-07T06:05:00.000Z" }), true);
  assert.equal(check({ ends_at: "2027-11-07T21:50:00.000Z" }), true);
  for (const change of [
    { ends_at: "2027-11-07T06:00:00.000Z" }, { ends_at: "2027-11-07T05:59:59.999Z" },
    { starts_at: row(1).ends_at }, { starts_at: "2027-11-07T06:10:00.001Z" },
    { ends_at: "2027-11-07T21:50:00.001Z" }, { ends_at: "2027-11-07T06:10:00Z" },
    { starts_at: "2027-11-07T01:50:00.000-04:00" },
    { starts_at: "2027-11-31T05:50:00.000Z", ends_at: "2027-12-01T06:10:00.000Z" },
  ]) assert.equal(check(change), false);
});
