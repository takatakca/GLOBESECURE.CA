import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { availablePatrolChoices, displayableReport, watchPatrolReads } from "../lib/patrol-read.mjs";

function fixture(hidden = false) {
  const doc = new EventTarget();
  doc.hidden = hidden;
  const win = new EventTarget();
  const timers = new Map();
  let next = 0;
  win.setInterval = (tick, delay) => {
    assert.equal(delay, 60000);
    timers.set(++next, tick);
    return next;
  };
  win.clearInterval = id => timers.delete(id);
  const loads = [];
  const results = [];
  const reader = watchPatrolReads(async signal => {
    const pending = Promise.withResolvers();
    loads.push({ signal, finish: pending.resolve });
    const value = await pending.promise;
    if (!signal.aborted) results.push(value);
  }, () => results.push("concealed"), doc, win);
  return {
    reader, loads, results, timers,
    tick() { for (const tick of timers.values()) tick(); },
    show(value) { doc.hidden = !value; doc.dispatchEvent(new Event("visibilitychange")); },
    navigate(type, persisted = false) { win.dispatchEvent(Object.assign(new Event(type), { persisted })); },
    checkCleanup() {
      assert.equal(timers.size, 0);
      assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
      for (const event of ["pageshow", "pagehide"]) assert.equal(getEventListeners(win, event).length, 0);
    },
  };
}

test("a hidden tab starts no reads and duplicate restore events start one visible refresh", async () => {
  const f = fixture(true);
  await f.reader.refresh();
  assert.equal(f.loads.length, 0);
  f.show(true);
  f.navigate("pageshow");
  f.tick();
  assert.equal(f.loads.length, 1);
  assert.equal(f.timers.size, 1);
  f.show(false);
  f.navigate("pagehide");
  assert.equal(f.loads[0].signal.aborted, true);
  assert.equal(f.timers.size, 0);
  f.show(true);
  assert.equal(f.loads.length, 1);
  f.navigate("pageshow");
  f.show(true);
  assert.equal(f.loads.length, 2);
  f.loads[1].finish("restored");
  f.loads[0].finish("old");
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(f.results, ["concealed", "restored"]);
  f.tick();
  assert.equal(f.loads.length, 3);
  f.reader.dispose();
  assert.equal(f.loads[2].signal.aborted, true);
  f.checkCleanup();
});

test("restoring without pagehide conceals the report and replaces one active read and timer", async () => {
  const f = fixture();
  f.navigate("pageshow");
  assert.equal(f.loads.length, 1);
  const [obsolete] = f.loads;
  f.navigate("pageshow", true);
  assert.equal(obsolete.signal.aborted, true);
  assert.deepEqual(f.results, ["concealed"]);
  f.show(true);
  f.tick();
  assert.equal(f.loads.length, 2);
  assert.equal(f.timers.size, 1);
  f.loads[1].finish("new");
  obsolete.finish("old");
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(f.results, ["concealed", "new"]);
  // A fully delivered report also needs to be retired, with no active GET.
  f.navigate("pageshow", true);
  assert.deepEqual(f.results, ["concealed", "new", "concealed"]);
  assert.equal(f.loads.length, 3);
  f.reader.dispose();
  f.checkCleanup();
});

test("a cached restore stays concealed while hidden and starts one read on return", () => {
  const f = fixture();
  f.show(false);
  f.navigate("pagehide", true);
  f.navigate("pageshow", true);
  assert.deepEqual(f.results, ["concealed"]);
  assert.equal(f.timers.size, 0);
  assert.equal(f.loads.length, 1);
  f.show(true);
  f.navigate("pageshow");
  assert.equal(f.loads.length, 2);
  assert.equal(f.timers.size, 1);
  f.reader.dispose();
  f.checkCleanup();
});

test("a manual refresh supersedes a slow read and disposal leaves no callbacks for a previous period", async () => {
  const f = fixture();
  const second = f.reader.refresh();
  assert.equal(f.loads[0].signal.aborted, true);
  f.loads[0].finish("old");
  await Promise.resolve();
  await Promise.resolve();
  f.tick();
  assert.equal(f.loads.length, 2);
  f.reader.dispose();
  f.reader.dispose();
  f.loads[1].finish("also old");
  await second;
  f.show(true);
  f.navigate("pageshow");
  await f.reader.refresh();
  assert.equal(f.loads.length, 2);
  assert.deepEqual(f.results, []);
  f.checkCleanup();
});

const id = "123e4567-e89b-42d3-a456-426614174001";
const site_id = "123e4567-e89b-42d3-a456-426614174002";
const period = { start: "2026-11-01", end: "2026-11-01" };
const plan = {
  id, assignment_id: "123e4567-e89b-42d3-a456-426614174003", checkpoint_id: "123e4567-e89b-42d3-a456-426614174004",
  due_at: "2026-11-02T04:59:59.999Z", grace_minutes: 15, status: "scheduled", created_at: "2026-11-01T04:30:00.000Z",
  agent_sub: "agent", assignment_title: "Quart", assignment_status: "scheduled",
  starts_at: "2026-11-02T01:00:00.000Z", ends_at: "2026-11-02T07:00:00.000Z",
  checkpoint_label: "Entrée", checkpoint_active: true, site_name: "Site", site_active: true,
  visit_at: null, display_status: "upcoming",
};
const data = { checked_at: "2026-11-01T05:00:00.000Z", period, plans: [plan] };
const visible = (row, checked_at = data.checked_at) => displayableReport({ checked_at, period, plans: [row] }, period);

test("an older response cannot reappear even when the filtered report is empty", () => {
  for (const plans of [[], data.plans]) {
    const incoming = { ...data, plans };
    assert.ok(displayableReport(incoming, period, data.checked_at));
    assert.ok(displayableReport(incoming, period, "2026-11-01T04:59:59.999Z"));
    assert.equal(displayableReport(incoming, period, "2026-11-01T05:00:00.001Z"), false);
    assert.equal(displayableReport(incoming, period, "invalid"), false);
  }
});

test("the last local minute is visible, but duplicate, malformed and stale rows cannot reopen an export", () => {
  assert.ok(displayableReport(data, period));
  assert.ok(displayableReport({ ...data, period: null }, null));
  const hour = { ...period, hour: "2026-11-02T04:00:00.000Z" };
  assert.ok(displayableReport({ ...data, period: hour }, hour));
  for (const extra of [{ checked_at: null }, { period: null }, { plans: [plan, plan] },
    { plans: [plan, { ...plan, id: plan.id.toUpperCase() }] },
    { checked_at: "2026-11-01T05:00:00Z" }, { checked_at: "2026-11-31T04:00:00.000Z" },
    { tenant_id: "private" }, { period: { ...period, format: "csv" } },
    { plans: [null] }, { plans: [{ ...plan, due_at: "2026-11-02T05:00:00.000Z" }] },
    { plans: [{ ...plan, checkpoint_label: {} }] }, { plans: [{ ...plan, grace_minutes: 0 }] }]) {
    assert.equal(displayableReport({ ...data, ...extra }, period), false);
  }
});

test("serialized plans require the complete public fields and real UTC timestamps", () => {
  for (const key of Object.keys(plan)) {
    const partial = { ...plan };
    delete partial[key];
    assert.equal(visible(partial), false, key);
  }
  for (const change of [
    { assignment_id: "bad" }, { checkpoint_id: null }, { created_by_sub: "private" },
    { agent_sub: " " }, { agent_sub: null }, { assignment_matches: "false" }, { assignment_matches: null },
    { checkpoint_active: 1 }, { site_active: "true" }, { status: "completed" }, { assignment_status: "pending" },
    { starts_at: plan.ends_at }, { ends_at: "2026-11-31T07:00:00.000Z" },
    { created_at: "2026-11-01T00:30:00.000-04:00" }, { due_at: "2026-11-02T04:59:59Z" },
    { visit_at: "2026-11-02T04:59:59Z", display_status: "completed" },
    { display_status: "reschedule" }, { display_status: "completed" }, { display_status: "suspended" },
  ]) assert.equal(visible({ ...plan, ...change }), false, JSON.stringify(change));
});

test("the checked instant controls the ten-minute display window and inclusive grace deadline", () => {
  const due = Date.parse(plan.due_at);
  const grace = plan.grace_minutes * 60000;
  for (const [offset, expected, wrong] of [
    [-600001, "upcoming", "due"], [-600000, "due", "upcoming"],
    [0, "due", "overdue"], [grace, "due", "overdue"], [grace + 1, "overdue", "due"],
  ]) {
    const checked = new Date(due + offset).toISOString();
    assert.equal(visible({ ...plan, display_status: expected }, checked), true, checked);
    assert.equal(visible({ ...plan, display_status: wrong }, checked), false, checked);
  }
});

test("cancellation, visits and inactive points take precedence over the time window", () => {
  const checked = "2026-11-02T06:00:00.000Z";
  for (const [change, display_status] of [
    [{ site_active: false }, "suspended"], [{ checkpoint_active: false }, "suspended"],
    [{ checkpoint_active: false, visit_at: plan.due_at }, "completed"],
    [{ status: "cancelled" }, "cancelled"], [{ assignment_status: "cancelled", visit_at: plan.due_at }, "cancelled"],
  ]) {
    assert.equal(visible({ ...plan, ...change, display_status }, checked), true);
    assert.equal(visible({ ...plan, ...change, display_status: "overdue" }, checked), false);
  }
});

test("visits count only inside the grace window and before the end of the shift", () => {
  const due = Date.parse(plan.due_at);
  const checked = "2026-11-02T06:00:00.000Z";
  const visited = { ...plan, display_status: "completed", visit_at: plan.due_at };
  const grace = plan.grace_minutes * 60000;
  for (const [offset, valid] of [[-600001, false], [-600000, true], [grace, true], [grace + 1, false]]) {
    assert.equal(visible({ ...visited, visit_at: new Date(due + offset).toISOString() }, checked), valid);
  }
  assert.equal(visible(visited, new Date(due - 1).toISOString()), false);
  assert.equal(visible({ ...visited, created_at: new Date(due + 1).toISOString() }, checked), false);
  assert.equal(visible({ ...visited, ends_at: plan.due_at }, checked), false);
});

test("mixed reports conceal attribution on rescheduled plans, including after cancellation", () => {
  const current = { ...plan, id: "123e4567-e89b-42d3-a456-426614174005", assignment_matches: true };
  const moved = { ...plan, id: "123e4567-e89b-42d3-a456-426614174006", assignment_matches: false,
    agent_sub: null, visit_at: null, display_status: "reschedule" };
  const mixed = row => displayableReport({ ...data, plans: [plan, current, row] }, period);
  assert.equal(mixed(moved), true);
  assert.equal(visible({ ...current, agent_sub: null }), false);
  assert.equal(visible({ ...current, starts_at: plan.due_at }), true);
  assert.equal(visible({ ...current, ends_at: plan.due_at }), false);
  assert.equal(visible({ ...moved, ends_at: plan.due_at }), true);
  for (const field of ["status", "assignment_status"]) {
    const cancelled = { ...moved, [field]: "cancelled", display_status: "cancelled" };
    assert.equal(mixed(cancelled), true);
    assert.equal(mixed({ ...cancelled, display_status: "reschedule" }), false);
    assert.equal(mixed({ ...cancelled, agent_sub: "agent" }), false);
  }
  for (const change of [
    { agent_sub: "agent" }, { visit_at: plan.due_at }, { display_status: "upcoming" },
    { display_status: "cancelled" }, { assignment_matches: true }, { id: plan.id },
  ]) assert.equal(mixed({ ...moved, ...change }), false);
});

test("choices require both lists and omit inactive checkpoints or expired assignments", () => {
  const slot = { id, site_id, title: "Quart", agent_sub: "agent", status: "scheduled",
    starts_at: "2026-11-01T05:00:00.000Z", ends_at: "2026-11-01T06:00:00.000Z" };
  const point = { id, site_id, site_name: "Site", label: "Porte", active: true };
  assert.equal(availablePatrolChoices([], undefined), null);
  assert.equal(availablePatrolChoices(null, [point]), null);
  const now = Date.parse(slot.starts_at);
  assert.deepEqual(availablePatrolChoices([slot, null, { ...slot, ends_at: slot.starts_at }],
    [point, { ...point, active: false }], now), { available: [slot], points: [point] });
});
