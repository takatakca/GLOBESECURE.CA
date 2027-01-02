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
    navigate(type) { win.dispatchEvent(new Event(type)); },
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
  id, assignment_title: "Quart", checkpoint_label: "Entrée", site_name: "Site", agent_sub: "agent",
  due_at: "2026-11-02T04:59:59.999Z", grace_minutes: 15, display_status: "upcoming", visit_at: null,
};

test("the last local minute is visible, but duplicate, malformed and stale rows cannot reopen an export", () => {
  const data = { checked_at: "2026-11-01T05:00:00.000Z", period, plans: [plan] };
  assert.ok(displayableReport(data, period));
  for (const extra of [{ checked_at: null }, { period: null }, { plans: [plan, plan] },
    { plans: [null] }, { plans: [{ ...plan, due_at: "2026-11-02T05:00:00.000Z" }] },
    { plans: [{ ...plan, checkpoint_label: {} }] }, { plans: [{ ...plan, grace_minutes: 0 }] }]) {
    assert.equal(displayableReport({ ...data, ...extra }, period), false);
  }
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
