import test from "node:test";
import assert from "node:assert/strict";
import { reviewTaskRevision, confirmTaskRevision } from "../lib/site-task-review.mjs";
import { beginSupervisorTaskRead, supervisorTaskTime } from "../lib/site-task-window.mjs";
import { taskDeadline } from "../lib/site-task-deadline.mjs";

const now = Date.parse("2028-01-04T12:00:00.000Z");
const precise = "2028-01-04T14:00:00.123456Z";
const task = {
  id: "123e4567-e89b-42d3-a456-426614174002", version: 2, status: "acknowledged", can_act: true,
  title: "Entrée sud", instructions: "Vérifier la porte.", due_at: "2028-01-04T14:00:00.123Z",
  starts_at: "2028-01-04T13:00:00.000Z", ends_at: "2028-01-04T17:00:00.000Z",
  events: [{ due_at: "2028-01-04T14:00:00.123111Z" }, { due_at: precise }]
};
const change = {
  action: "revise", taskId: task.id, version: task.version, expectedStatus: task.status,
  title: "Entrée nord", instructions: "Fermer la porte.\nVérifier la serrure.", dueAt: "2028-01-04T15:00:00.000Z"
};

test("review and confirmation use the same normalized revision and display changes in field order", () => {
  const draft = { ...change, title: "  Entrée nord ", instructions: " Fermer la porte.\r\nVérifier la serrure. ",
    dueAt: "2028-01-04T15:00Z" };
  const review = reviewTaskRevision(task, draft, now);
  assert.equal(review.target, task);
  assert.deepEqual(review, {
    target: task, change, dueAt: change.dueAt, changes: [
      { field: "title", before: task.title, after: change.title },
      { field: "instructions", before: task.instructions, after: change.instructions },
      { field: "due_at", before: precise, after: change.dueAt }
    ]
  });
  assert.deepEqual(confirmTaskRevision(review, task, now + 1), change);
});

test("an unchanged millisecond preserves the latest journal deadline without adding a false difference", () => {
  const same = { ...change, title: task.title, instructions: task.instructions, dueAt: task.due_at };
  const review = reviewTaskRevision(task, same, now);
  assert.deepEqual(review, { target: task, change: same, changes: [], dueAt: precise });
  assert.deepEqual(confirmTaskRevision(review, task, now), same);
  for (const due_at of ["invalid", "2028-01-04T14:00:00.124000Z"]) {
    assert.equal(reviewTaskRevision({ ...task, events: [{ due_at }] }, same, now), null);
  }
  const pending = { ...task, status: "pending" };
  delete pending.events;
  const edit = { ...same, expectedStatus: "pending", title: change.title };
  const titleOnly = reviewTaskRevision(pending, edit, now);
  assert.equal(titleOnly.dueAt, task.due_at);
  assert.deepEqual(titleOnly.changes, [{ field: "title", before: task.title, after: edit.title }]);
  assert.deepEqual(confirmTaskRevision(titleOnly, pending, now), edit);
});

test("deadlines must be strictly future and may equal either shift boundary", () => {
  for (const dueAt of [task.starts_at, task.ends_at]) {
    const edit = { ...change, dueAt };
    const deadline = Date.parse(dueAt);
    const review = reviewTaskRevision(task, edit, deadline - 1);
    assert.deepEqual(confirmTaskRevision(review, task, deadline - 1), edit);
    for (const time of [deadline, deadline + 1, NaN, undefined]) {
      assert.equal(reviewTaskRevision(task, edit, time), null);
      assert.equal(confirmTaskRevision(review, task, time), null);
    }
  }
  for (const dueAt of ["2028-01-04T12:59:59.999Z", "2028-01-04T17:00:00.001Z", "invalid"]) {
    assert.equal(reviewTaskRevision(task, { ...change, dueAt }, now), null);
  }
});

test("review rejects unauthorized tasks and edits inconsistent with the displayed state", () => {
  for (const patch of [
    { action: "create" }, { taskId: "123e4567-e89b-42d3-a456-426614174099" },
    { version: 3 }, { expectedStatus: "pending" }, { expectedStatus: undefined },
    { instructions: "" }, { title: "ab" }, { proof: "unexpected" }
  ]) assert.equal(reviewTaskRevision(task, { ...change, ...patch }, now), null);
  for (const target of [null, { ...task, can_act: false }, { ...task, status: "completed" }]) {
    assert.equal(reviewTaskRevision(target, change, now), null);
  }
});

test("confirmation requires the original task object and a still valid target", () => {
  const review = reviewTaskRevision(task, change, now);
  assert.equal(confirmTaskRevision(null, task, now), null);
  assert.equal(confirmTaskRevision(review, { ...task }, now), null);
  for (const patch of [{ can_act: false }, { status: "pending" }, { version: 3 }, { ends_at: task.due_at }]) {
    const target = { ...task };
    const prior = reviewTaskRevision(target, change, now);
    Object.assign(target, patch);
    assert.equal(confirmTaskRevision(prior, target, now), null);
  }
});

test("creation and review share the same server clock even when the device is days ahead", () => {
  let elapsed = 0;
  const finish = beginSupervisorTaskRead({
    now: () => now + 3 * 86400000 + elapsed,
    monotonic: () => elapsed
  });
  elapsed = 520;
  const remaining = finish({ tasks: [task], assignments: [] }, new Date(now).toISOString(), task.ends_at);
  const current = () => supervisorTaskTime(task.ends_at, remaining);
  assert.equal(current(), now + 520);
  const assignment = { starts_at: task.starts_at, ends_at: task.ends_at };
  assert.equal(taskDeadline({ atEnd: true }, assignment, current()), task.ends_at);
  const review = reviewTaskRevision(task, change, current());
  assert.deepEqual(confirmTaskRevision(review, task, current()), change);
  elapsed = Date.parse(change.dueAt) - now;
  assert.equal(confirmTaskRevision(review, task, current()), null);
  assert.equal(taskDeadline({ atEnd: true }, assignment, current()), task.ends_at);
  elapsed = Date.parse(task.ends_at) - now;
  assert.ok(Number.isNaN(current()));
  assert.equal(taskDeadline({ atEnd: true }, assignment, current()), null);
  for (const value of [0, Infinity, NaN, -1]) {
    assert.ok(Number.isNaN(supervisorTaskTime(task.ends_at, () => value)));
  }
  assert.ok(Number.isNaN(supervisorTaskTime("invalid", () => 1000)));
});
