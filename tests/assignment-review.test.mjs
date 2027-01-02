import test from "node:test";
import assert from "node:assert/strict";
import { fetchAssignmentReview, reviewAction, reviewId, validAssignmentReview } from "../lib/assignment-review.mjs";

const id = "123e4567-e89b-42d3-a456-426614174001";
const other = "123e4567-e89b-42d3-a456-426614174002";
const assignment = {
  id, agent_sub: "agent-test", title: "Quart de nuit", site_id: other, site_label: "Site test",
  starts_at: "2028-02-29T14:00:00.123Z", ends_at: "2028-02-29T22:00:00.123Z",
  status: "scheduled", revision: "0",
};
const check = (change, minimum = "0") => validAssignmentReview({ assignment: { ...assignment, ...change } }, id, minimum);

test("continuing the draft never adopts another revision and rechecks the start time", () => {
  const start = Date.parse(assignment.starts_at);
  const action = (changes, stale = false, now = start - 1) =>
    reviewAction(assignment, { ...assignment, ...changes }, stale, now);
  assert.equal(action({}), "resume");
  assert.equal(action({}, true), "refresh");
  assert.equal(action({ agent_sub: "changed" }), "refresh");
  assert.equal(action({ revision: "1" }), "reopen");
  assert.equal(action({ revision: "2", title: "Mandat actuel" }, true), "reopen");
  assert.equal(action({ revision: "1" }, true, start), "unavailable");
  assert.equal(action({}, "started", start - 60000), "unavailable", "server start decision overrides a slow client clock");
  assert.equal(action({ revision: "1" }, "started", start - 60000), "unavailable");
  assert.equal(action({ status: "cancelled" }), "unavailable");
  assert.equal(action({ id: other }), "unavailable");
  assert.equal(reviewAction(assignment, undefined, false, start - 1), "unavailable");
});

test("only a current, matching assignment is read without transmitting identities or draft data", async () => {
  const owner = new AbortController();
  const response = { status: 200, json: async () => ({ assignment }) };
  let sent;
  const request = async (url, options) => { sent = { url, options }; return response; };
  assert.deepEqual(await fetchAssignmentReview(assignment, owner.signal, request), { assignment });
  assert.equal(sent.url, "/api/supervision/assignments?review=" + id);
  assert.deepEqual(sent.options, {
    signal: owner.signal, redirect: "error", credentials: "same-origin", mode: "same-origin", cache: "no-store",
  });
  for (const invalid of [
    { status: 503 }, { ...response, redirected: true }, { ...response, status: 206 },
    { status: 200, json: async () => ({ assignment, roster: [] }) },
  ]) assert.equal(await fetchAssignmentReview(assignment, owner.signal, async () => invalid), null);
  assert.deepEqual(await fetchAssignmentReview(assignment, owner.signal, async () => ({ status: 404 })), { missing: true });
  const late = async () => ({ status: 200, json() { owner.abort(); return { assignment }; } });
  assert.equal(await fetchAssignmentReview(assignment, owner.signal, late), null);
});

test("review accepts one assignment UUID with no list filters or other selectors", () => {
  const parse = query => reviewId(new URLSearchParams(query));
  assert.equal(parse({ review: id }), id);
  for (const query of [
    "", "review", { review: "invalid" }, { review: " " + id }, { review: id + " " },
    { id }, { review: id, after: other }, { review: id, rosterPage: "1" }, { review: id, tenant_id: "other" },
    "review=" + id + "&review=" + id, "review=" + id + "&%72eview=" + other,
  ]) assert.equal(parse(query), null);
});

test("a review describes exactly the requested assignment, including a cancelled or unlinked one", () => {
  assert.equal(check({}), true);
  assert.equal(check({ status: "cancelled" }), true);
  assert.equal(check({ site_id: null }), true);
  assert.equal(validAssignmentReview({ assignment }, other, "0"), false);
  assert.equal(validAssignmentReview({ assignment: { ...assignment, id: "bad" } }, "bad", "0"), false);
  for (const change of [
    { id: other }, { site_id: "bad" }, { site_id: "" }, { status: "inactive" }, { status: "completed" },
    { agent_sub: " " }, { title: null }, { site_label: "" }, { tenant_id: "private" }, { created_by_sub: "private" },
  ]) assert.equal(check(change), false);
  for (const data of [null, [], {}, { assignment: null }, { assignment: [assignment] },
    { assignment, roster: [] }, { assignment, error: "stale" }]) {
    assert.equal(validAssignmentReview(data, id, "0"), false);
  }
  for (const key of Object.keys(assignment)) {
    const partial = { ...assignment };
    delete partial[key];
    assert.equal(validAssignmentReview({ assignment: partial }, id, "0"), false, key);
  }
});

test("revision comparisons preserve bigint precision and never accept an older snapshot", () => {
  for (const [revision, minimum, expected] of [
    ["10", "9", true], ["9", "10", false],
    ["9007199254740992", "9007199254740993", false],
    ["9007199254740993", "9007199254740993", true],
    ["9223372036854775806", "9223372036854775807", false],
    ["9223372036854775807", "9223372036854775806", true],
  ]) assert.equal(check({ revision }, minimum), expected, revision);
  for (const invalid of [null, 0, ["1"], "", "01", "-1", "+1", "1.0", "1e2", " 1", "9223372036854775808"]) {
    assert.equal(check({ revision: invalid }), false);
    assert.equal(check({ revision: "9223372036854775807" }, invalid), false);
  }
});

test("review times are canonical UTC milliseconds and span at most sixteen hours", () => {
  assert.equal(check({ ends_at: "2028-02-29T14:00:00.124Z" }), true);
  assert.equal(check({ ends_at: "2028-03-01T06:00:00.123Z" }), true);
  for (const change of [
    { ends_at: assignment.starts_at }, { ends_at: "2028-02-29T14:00:00.122Z" },
    { ends_at: "2028-03-01T06:00:00.124Z" }, { starts_at: "2028-02-29T09:00:00.123-05:00" },
    { ends_at: "2028-02-29T22:00:00Z" }, { starts_at: "2028-02-29T14:00:00.123456Z" },
    { starts_at: "2027-02-29T14:00:00.123Z", ends_at: "2027-03-01T22:00:00.123Z" },
  ]) assert.equal(check(change), false);
});
