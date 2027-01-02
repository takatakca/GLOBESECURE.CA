import test from "node:test";
import assert from "node:assert/strict";
import { historyParams, validHistoryPage } from "../lib/assignment-history.mjs";
import { assignmentHistoryPage } from "../lib/assignment-history-page.mjs";

const id = "123e4567-e89b-42d3-a456-426614174000";
const parse = suffix => historyParams(new URLSearchParams("id=" + id + suffix));
const before = { title: "Quart", agentSub: "a", siteLabel: "Hall",
  startsAt: "2027-11-07T05:30:00Z", endsAt: "2027-11-07T10:00:00Z" };
const event = { actor_sub: "supervisor", changed_at: "2027-11-01T01:30:00Z",
  previous_values: before, current_values: { ...before, startsAt: "2027-11-07T06:30:00Z" } };

test("an explicit page opts in and a continuation always carries the revision", () => {
  assert.deepEqual(parse(""), { id, page: 1, revision: null, legacy: true });
  assert.deepEqual(parse("&page=2&revision=101"), { id, page: 2, revision: "101", legacy: false });
  for (const bad of ["&page=2", "&revision=1", "&id=" + id, "&page=1&page=1", "&page=0",
    "&page=1.5", "&page=1e3", "&page=01", "&page=90071992547410", "&page=2&revision=01",
    "&page=1&revision=0&revision=0", "&tenant=other", "&limit=10"]) assert.equal(parse(bad), null);
});

test("missing, empty, stale and last-page history are distinct", async () => {
  const read = (rows, query) => assignmentHistoryPage({ query: async (_sql, params) => {
    assert.deepEqual(params, ["org", id, 100, (query.page - 1) * 100]);
    return { rows };
  } }, "org", query);
  const first = parse("&page=1");
  const second = parse("&page=2&revision=101");
  assert.equal(await read([], first), null);
  assert.deepEqual(await read([{ revision: "0", changed_at: null }], first),
    { page: 1, revision: "0", events: [], has_more: false });
  assert.deepEqual(await read([{ revision: "102", ...event }], second), { stale: true });
  const last = await read([{ revision: "101", ...event, id: "private" }], second);
  assert.deepEqual(last, { page: 2, revision: "101", events: [event], has_more: false });
  assert.equal(validHistoryPage(last, second), true);
  for (const patch of [{ page: 1 }, { revision: "102" }, { events: [] }, { has_more: true },
    { events: [{ ...event, current_values: null }] },
    { events: [{ ...event, previous_values: { ...before, startsAt: "bad" } }] }]) {
    assert.equal(validHistoryPage({ ...last, ...patch }, second), false);
  }
});
