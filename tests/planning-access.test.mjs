import test from "node:test";
import assert from "node:assert/strict";
import { initialPlanningState, planningState } from "../lib/planning-access.mjs";

const read = (state, result, query = state.query) => planningState(state, { type: "read", query, result });
const deny = state => ({ type: "deny", owner: state.owner });
const advance = state => ({ type: "navigate", owner: state.owner, changes: { rosterPage: 2, day: "2027-01-02" } });
const retry = state => planningState(state, { type: "retry" });
const loaded = { page: { assignments: [], roster: [] } };

test("refusal of a related request supersedes both visible lists and a pending refresh", () => {
  const open = read(initialPlanningState(), loaded);
  const pending = planningState(open, advance(open));
  assert.equal(pending.query.rosterPage, 2);
  for (const state of [open, pending]) {
    const closed = planningState(state, deny(open));
    assert.equal(closed.denied, true);
    assert.equal(closed.query, null);
    assert.equal(closed.result, null);
    assert.notEqual(closed.owner, open.owner);
    assert.equal(read(closed, loaded, state.query), closed);
    assert.equal(planningState(closed, advance(open)), closed);
  }
});

test("only a successful manual recheck can reopen the panel with fresh first pages", () => {
  const open = initialPlanningState();
  const closed = read(open, { denied: true });
  const checking = retry(closed);
  assert.equal(checking.denied, true);
  assert.deepEqual(checking.query, { path: [null], day: "", rosterPage: 1 });
  assert.notEqual(checking.query, open.query);
  assert.equal(retry(checking), checking);
  assert.equal(read(checking, loaded, open.query), checking);
  for (const failed of [{ error: "timeout" }, { error: "missing" }, { denied: true }]) {
    const locked = read(checking, failed);
    assert.equal(locked.denied, true);
    assert.equal(locked.query, null);
    const next = retry(locked);
    assert.equal(read(next, loaded, checking.query), next);
    const current = read(next, loaded);
    assert.equal(current.denied, false);
    assert.equal(current.result, loaded);
    assert.equal(planningState(current, deny(open)), current);
    assert.equal(planningState(current, advance(open)), current);
  }
});

test("ordinary read failures keep the current editor but withhold the page until refreshed", () => {
  const state = initialPlanningState();
  const page = planningState(state, advance(state));
  assert.equal(read(page, { denied: true }, state.query), page);
  const failure = read(page, { error: "unavailable" });
  assert.equal(failure.owner, state.owner);
  assert.equal(failure.result.page, undefined);
  assert.equal(failure.denied, false);
  assert.equal(retry(failure), failure);
  assert.equal(planningState(failure, advance(failure)).result, null);
});
