import test from "node:test";
import assert from "node:assert/strict";
import { assignmentOverlapsDay, matchesAssignmentDay, supervisorListUrl, validAssignmentDay } from "../lib/assignment-day.mjs";
import { supervisorPageParams } from "../lib/supervisor-assignment-page.mjs";

const parse = query => supervisorPageParams(new URLSearchParams(query));
const overlaps = (day, starts_at, ends_at) => assignmentOverlapsDay({ starts_at, ends_at }, day);

test("assignment filters require a complete real Gregorian day", () => {
  for (const day of ["0001-01-01", "0096-02-29", "2000-02-29", "2028-02-29", "9999-12-31"]) {
    assert.equal(validAssignmentDay(day), true, day);
  }
  for (const day of [
    null, undefined, 20261101, ["2026-11-01"], "", "0000-01-01", "10000-01-01", "1900-02-29",
    "2026-02-29", "2026-04-31", "2026-00-01", "2026-11-00", "2026-1-01", "2026-11-1",
    " 2026-11-01", "2026-11-01 ", "2026-11-01T00:00:00Z",
  ]) assert.equal(validAssignmentDay(day), false, String(day));
});

test("one optional day combines with either supervisor cursor and leaves legacy queries unchanged", () => {
  const day = "2026-11-01";
  const after = "123e4567-e89b-42d3-a456-426614174001";
  assert.deepEqual(parse(""), { after: null, rosterPage: 1 });
  assert.deepEqual(parse({ after, rosterPage: "3" }), { after, rosterPage: 3 });
  assert.deepEqual(parse({ day }), { day, after: null, rosterPage: 1 });
  assert.deepEqual(parse({ day, after }), { day, after, rosterPage: 1 });
  assert.deepEqual(parse({ rosterPage: "2", day }), { day, after: null, rosterPage: 2 });
  assert.deepEqual(parse({ after, day, rosterPage: "2" }), { day, after, rosterPage: 2 });
  for (const bad of [
    "day", { day: "" }, { day: "2026-11-31" }, { day, review: after }, { day, siteId: after },
    { day, after: "bad" }, { day, rosterPage: "01" }, "day=" + day + "&%64ay=" + day,
    "day=" + day + "&after=" + after + "&after=" + after, "day=" + day + "&rosterPage=1&rosterPage=2",
  ]) assert.equal(parse(bad), null);
});

for (const [day, hours, start, end] of [
  ["2026-03-08", 23, "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"],
  ["2026-11-01", 25, "2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z"],
]) {
  test("the " + hours + "-hour Montréal day includes shifts crossing either midnight but excludes adjacent ones", () => {
    const move = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();
    assert.equal(overlaps(day, move(start, -3600000), start), false);
    assert.equal(overlaps(day, move(start, -3600000), move(start, 1)), true);
    assert.equal(overlaps(day, start, move(start, 1)), true);
    assert.equal(overlaps(day, move(end, -1), end), true);
    assert.equal(overlaps(day, move(end, -1), move(end, 3600000)), true);
    assert.equal(overlaps(day, end, move(end, 3600000)), false);
  });
}

test("both local days see an overnight assignment, including a New Year rollover", () => {
  const overnight = { starts_at: "2027-01-01T04:30:00.000Z", ends_at: "2027-01-01T06:30:00.000Z" };
  assert.equal(assignmentOverlapsDay(overnight, "2026-12-31"), true);
  assert.equal(assignmentOverlapsDay(overnight, "2027-01-01"), true);
  assert.equal(assignmentOverlapsDay(overnight, "2027-01-02"), false);
  assert.equal(assignmentOverlapsDay(overnight, "2026-12-32"), false);
});

test("the filter travels with either list and rejects stale and mixed responses", () => {
  const day = "2027-01-01";
  const id = "123e4567-e89b-42d3-a456-426614174001";
  const query = { path: [null, id], rosterPage: 3, day };
  const params = state => new URL(supervisorListUrl(state), "https://example.org").searchParams;
  assert.deepEqual(supervisorPageParams(params(query)), { after: id, rosterPage: 3, day });
  assert.deepEqual(supervisorPageParams(params({ ...query, path: [null], day: "" })), { after: null, rosterPage: 3 });
  const overnight = { starts_at: "2027-01-01T04:30:00.000Z", ends_at: "2027-01-01T06:30:00.000Z" };
  const filtered = { day, assignments: [overnight] };
  assert.equal(matchesAssignmentDay(filtered, day), true);
  assert.equal(matchesAssignmentDay({ day, assignments: [] }, day), true);
  assert.equal(matchesAssignmentDay(filtered, "2026-12-31"), false);
  assert.equal(matchesAssignmentDay(filtered, ""), false);
  assert.equal(matchesAssignmentDay({ assignments: [overnight] }, ""), true);
  assert.equal(matchesAssignmentDay({ assignments: [] }, day), false);
  assert.equal(matchesAssignmentDay({ day, assignments: [overnight, { ...overnight, ends_at: "2027-01-01T05:00:00.000Z" }] }, day), false);
});

test("elapsed time is positive and bounded at sixteen hours even when clocks change", () => {
  const day = "2026-03-08";
  const start = "2026-03-08T05:00:00.000Z";
  assert.equal(overlaps(day, start, "2026-03-08T21:00:00.000Z"), true);
  assert.equal(overlaps(day, start, "2026-03-08T21:00:00.001Z"), false);
  const inside = "2026-03-08T05:01:00.000Z";
  assert.equal(overlaps(day, inside, inside), false);
  assert.equal(overlaps(day, "2026-03-08T05:02:00.000Z", inside), false);
  assert.equal(overlaps("2026-11-01", "2026-11-01T05:50:00.000Z", "2026-11-01T06:10:00.000Z"), true);
  assert.equal(overlaps(day, "2026-03-08T00:00:00.000-05:00", "2026-03-08T06:00:00.000Z"), false);
  assert.equal(overlaps(day, start, "2026-03-08T06:00:00Z"), false);
  assert.equal(overlaps("2026-03-01", "2026-02-29T06:00:00.000Z", "2026-03-01T07:00:00.000Z"), false);
});
