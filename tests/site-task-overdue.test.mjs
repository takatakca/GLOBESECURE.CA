import test from "node:test";
import assert from "node:assert/strict";
import { watchTaskOverdue } from "../lib/site-task-overdue.mjs";

const readAt = "2027-06-12T16:00:00.000Z";
const at = ms => new Date(Date.parse(readAt) + ms).toISOString();
const task = (n, due, fields = {}) => Object.freeze({
  id: "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0"),
  starts_at: at(-60_000), ends_at: at(5000), due_at: at(due),
  status: "pending", can_act: true, overdue: false, ...fields
});

function watch(tasks, supervisor = false, server = readAt, initial = 900) {
  const changes = [];
  const timers = new Map();
  let tick = initial;
  let next = 0;
  const clock = {
    setTimeout(fn, delay) { timers.set(next, { fn, delay }); return next++; },
    clearTimeout(handle) { timers.delete(handle); }
  };
  const stop = watchTaskOverdue(tasks, supervisor, server, ids => changes.push(ids), {
    clock, monotonic: () => tick
  });
  function wake(elapsed) {
    assert.equal(timers.size, 1);
    const [[handle, timer]] = timers;
    timers.delete(handle);
    tick = initial + elapsed;
    timer.fn();
  }
  return { changes, timers, stop, wake };
}

test("a single timer groups ties strictly after the deadline and publishes cumulative new IDs", () => {
  const first = task(1, 0);
  const second = task(2, 250, { status: "acknowledged" });
  const third = task(3, 250);
  const run = watch(Object.freeze([third, first, second]));
  assert.deepEqual(run.changes, []);
  assert.equal(run.timers.get(0).delay, 1);
  run.wake(1);
  assert.deepEqual(run.changes, [new Set([first.id])]);
  run.wake(250);
  assert.equal(run.changes.length, 1);
  run.wake(251);
  assert.deepEqual(run.changes, [new Set([first.id]), new Set([first.id, second.id, third.id])]);
  assert.equal(run.timers.size, 0);
  run.stop();
});

test("only an agent can see new lateness without an open shift", () => {
  const waiting = task(1, 100, { can_act: false, shift_id: null, shift_started_at: null });
  const active = task(2, 100);
  const tasks = [
    waiting, active, task(3, -100, { overdue: true }),
    task(4, 100, { status: "completed", can_act: false }),
    task(5, 5000), task(6, 5001)
  ];
  for (const supervisor of [true, false]) {
    const run = watch(tasks, supervisor);
    assert.deepEqual(run.changes, []);
    run.wake(101);
    assert.deepEqual(run.changes, [new Set(supervisor ? [active.id] : [active.id, waiting.id])]);
    assert.equal(run.timers.size, 0);
    run.stop();
  }
  assert.deepEqual(tasks.map(row => row.overdue), [false, false, true, false, false, false]);
});

test("a late wake skips ended tasks, including the exact end, while grouping live deadlines", () => {
  const live = [task(3, 200), task(4, 400)];
  const run = watch([task(1, 10, { ends_at: at(500) }), task(2, 20, { ends_at: at(999) }), ...live]);
  run.wake(999);
  assert.deepEqual(run.changes, [new Set(live.map(row => row.id))]);
  assert.equal(run.timers.size, 0);
  run.stop();
});

test("cleanup cancels handle zero and a queued callback cannot publish or reschedule", () => {
  const run = watch([task(1, 10), task(2, 500)]);
  const queued = run.timers.get(0).fn;
  run.stop();
  run.stop();
  queued();
  assert.equal(run.timers.size, 0);
  assert.deepEqual(run.changes, []);
});

test("unusable time metadata or clock readings cannot create a late flag", () => {
  const tasks = [task(1, 50)];
  for (const run of [
    watch([]), watch(tasks, false, "invalid"), watch(tasks, false, "2027-06-12T16:00:00Z"),
    watch(tasks, false, readAt, NaN), watch([task(2, 50, { ends_at: "invalid" })]),
    watch([task(3, 50, { due_at: "invalid" })])
  ]) {
    assert.deepEqual(run.changes, []);
    assert.equal(run.timers.size, 0);
    run.stop();
  }
  for (const elapsed of [NaN, -1]) {
    const run = watch(tasks);
    run.wake(elapsed);
    assert.deepEqual(run.changes, []);
    assert.equal(run.timers.size, 0);
    run.stop();
  }
});
