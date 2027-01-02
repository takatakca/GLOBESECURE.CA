import test from "node:test";
import assert from "node:assert/strict";
import { overdueTaskChoices, overdueTaskTarget, watchTaskOverdue } from "../lib/site-task-overdue.mjs";

const task = (n, fields = {}) => Object.freeze({
  id: "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0"),
  title: "Portail", version: 1, status: "pending", can_act: true, overdue: false,
  due_at: "2027-06-12T16:00:00.000Z", ends_at: "2027-06-12T20:00:00.000Z", ...fields
});
const choice = (index, row) => ({ index, id: row.id, version: row.version });

test("equal labels and deadlines retain the original card positions through the hundredth task", () => {
  const tasks = Object.freeze(Array.from({ length: 100 }, (_, i) => task(100 - i, {
    version: i + 1, status: i % 2 ? "acknowledged" : "pending"
  })));
  assert.deepEqual(overdueTaskChoices([], true, null), []);
  assert.deepEqual(overdueTaskChoices(tasks, true, null), []);
  const late = new Set([tasks[99].id, tasks[2].id, tasks[17].id]);
  const choices = overdueTaskChoices(tasks, true, late);
  assert.deepEqual(choices, [choice(2, tasks[2]), choice(17, tasks[17]), choice(99, tasks[99])]);
  for (const item of choices) assert.equal(overdueTaskTarget(tasks, true, late, item), tasks[item.index]);
});

test("a clock update inserts an earlier choice without redirecting a selection already made", () => {
  const early = task(1);
  const selected = task(2, { version: 7, status: "acknowledged" });
  const tasks = Object.freeze([early, selected]);
  const [item] = overdueTaskChoices(tasks, false, new Set([selected.id]));
  const late = new Set([selected.id, early.id]);
  assert.deepEqual(overdueTaskChoices(tasks, false, late), [choice(0, early), choice(1, selected)]);
  assert.equal(overdueTaskTarget(tasks, false, late, item), selected);
  assert.equal(overdueTaskTarget(tasks, false, null, item), null);
  assert.equal(early.overdue, false);
});

test("agents can navigate read-only work but inactive supervisor tasks and completed cards stay hidden", () => {
  const waiting = task(1, { can_act: false });
  const done = task(2, { status: "completed", can_act: false });
  const tasks = [waiting, done];
  const late = new Set(tasks.map(row => row.id));
  assert.deepEqual(overdueTaskChoices(tasks, true, late), []);
  assert.deepEqual(overdueTaskChoices(tasks, false, late), [choice(0, waiting)]);
  assert.equal(overdueTaskTarget(tasks, false, late, choice(0, waiting)), waiting);
  assert.equal(overdueTaskTarget(tasks, true, late, choice(0, waiting)), null);
  assert.equal(overdueTaskTarget(tasks, false, late, choice(1, done)), null);
  const alreadyLate = task(3, { can_act: false, overdue: true, status: "acknowledged" });
  assert.deepEqual(overdueTaskChoices([alreadyLate], false, null), [choice(0, alreadyLate)]);
});

test("a server overdue flag cannot transfer the selection to a moved, replaced or revised card", () => {
  const other = task(1, { overdue: true });
  const selected = task(2, { overdue: true, version: 3 });
  const tasks = Object.freeze([other, selected]);
  const choices = overdueTaskChoices(tasks, true, new Set([selected.id]));
  assert.deepEqual(choices, [choice(0, other), choice(1, selected)]);
  const item = choices[1];
  assert.equal(overdueTaskTarget(tasks, true, null, item), selected);
  for (const index of [-1, "1", 1.5, 2]) {
    assert.equal(overdueTaskTarget(tasks, true, null, { ...item, index }), null);
  }
  for (const refreshed of [
    [other], [selected, other], [other, task(3, { overdue: true, version: 3 })],
    [other, { ...selected, version: 4 }], [other, { ...selected, overdue: false }]
  ]) assert.equal(overdueTaskTarget(refreshed, true, null, item), null);
});

test("a badge timer adds a choice only after the due instant, without moving the current destination", () => {
  const first = task(1, { overdue: true, due_at: "2027-06-12T15:00:00.000Z" });
  const next = task(2);
  const rows = [first, next];
  const [selection] = overdueTaskChoices(rows, true, null);
  let now = 0;
  let wake, newlyLate;
  const stop = watchTaskOverdue(rows, true, next.due_at, ids => { newlyLate = ids; }, {
    monotonic: () => now,
    clock: {
      setTimeout(callback, ms) { assert.equal(ms, 1); wake = callback; return 1; },
      clearTimeout() {}
    }
  });
  assert.equal(newlyLate, undefined);
  now = 1;
  wake();
  assert.deepEqual(overdueTaskChoices(rows, true, newlyLate), [selection, choice(1, next)]);
  assert.equal(overdueTaskTarget(rows, true, newlyLate, selection), first);
  stop();
});
