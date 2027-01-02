import test from "node:test";
import assert from "node:assert/strict";
import { initialPlanningState, planningState } from "../lib/planning-access.mjs";

const read = (state, result, query = state.query) => planningState(state, { type: "read", query, result });
const deny = state => ({ type: "deny", owner: state.owner });
const advance = state => ({ type: "navigate", owner: state.owner, changes: { rosterPage: 2, day: "2027-01-02" } });
const retry = state => planningState(state, { type: "retry", owner: state.owner });
const suspend = state => planningState(state, { type: "suspend" });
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

test("leaving a loaded page retires the query and previous panel without asserting access loss", () => {
  const visible = read(initialPlanningState(), loaded);
  const pending = planningState(visible, advance(visible));
  for (const state of [visible, pending]) {
    const hidden = suspend(state);
    assert.equal(hidden.suspended, true);
    assert.equal(hidden.denied, false);
    assert.equal(hidden.query, null);
    assert.equal(hidden.result, null);
    assert.notEqual(hidden.owner, state.owner);
    assert.equal(suspend(hidden), hidden);
    assert.equal(planningState(hidden, advance(state)), hidden);
    assert.equal(planningState(hidden, { type: "retry", owner: state.owner }), hidden);
    const checking = retry(hidden);
    assert.deepEqual(checking.query, { path: [null], rosterPage: 1, day: "" });
    assert.equal(read(checking, loaded, state.query), checking);
    const current = read(checking, loaded);
    assert.equal(current.suspended, false);
    assert.equal(current.denied, false);
    assert.equal(current.result, loaded);
    assert.equal(planningState(current, deny(state)), current);
  }
});

test("restoration interrupts a recheck, preserves an existing refusal and never reuses an old retry", () => {
  const visible = initialPlanningState();
  const suspended = suspend(visible);
  const failed = read(retry(suspended), { error: "offline" });
  assert.equal(failed.suspended, true);
  assert.equal(failed.result.error, true);
  const denied = read(retry(failed), { denied: true });
  assert.equal(denied.denied, true);
  assert.equal(denied.suspended, false);
  for (const previous of [suspended, failed, denied]) {
    assert.equal(suspend(previous), previous);
    const checking = retry(previous);
    const restored = suspend(checking);
    assert.equal(restored.query, null);
    assert.equal(restored.denied, previous.denied);
    assert.equal(restored.suspended, previous.suspended);
    assert.equal(read(restored, loaded, checking.query), restored);
    assert.equal(planningState(restored, { type: "retry", owner: previous.owner }), restored);
  }
});
