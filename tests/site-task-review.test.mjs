import test from "node:test";
import assert from "node:assert/strict";
import { reviewTaskRevision, confirmTaskRevision } from "../lib/site-task-review.mjs";
import { beginSupervisorTaskRead, supervisorTaskTime } from "../lib/site-task-window.mjs";
import { taskDeadline } from "../lib/site-task-deadline.mjs";

const now = Date.parse("2028-01-04T13:15:00.000Z");
const precise = "2028-01-04T14:00:00.123456Z";
const revision = {
  action: "revise", version: 2, actor_sub: "supervisor", created_at: "2028-01-04T11:30:00.000Z",
  title: "Entrée sud", instructions: "Vérifier la porte.", due_at: precise, proof: ""
};
const task = {
  id: "123e4567-e89b-42d3-a456-426614174002", version: 2, status: "acknowledged", can_act: true,
  assignment_id: "123e4567-e89b-42d3-a456-426614174001", assignment_title: "Quart de jour",
  assignment_version: "9007199254740993", site_label: "Portail sud", agent_sub: "agent", overdue: false, proof: "",
  title: revision.title, instructions: revision.instructions, due_at: "2028-01-04T14:00:00.123Z",
  starts_at: "2028-01-04T13:00:00.000Z", ends_at: "2028-01-04T17:00:00.000Z",
  events_truncated: false, events: [
    { ...revision, action: "create", version: 1, due_at: "2028-01-04T14:00:00.123111Z",
      created_at: "2028-01-04T11:20:00.000Z" },
    revision,
    { ...revision, action: "acknowledge", actor_sub: "agent", created_at: "2028-01-04T13:01:00.000Z" }
  ]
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
  assert.deepEqual(review.change, change);
  assert.equal(review.dueAt, change.dueAt);
  assert.deepEqual(review.changes, [
    { field: "title", before: task.title, after: change.title },
    { field: "instructions", before: task.instructions, after: change.instructions },
    { field: "due_at", before: precise, after: change.dueAt }
  ]);
  assert.ok(Object.isFrozen(review.changes));
  assert.ok(review.changes.every(Object.isFrozen));
  assert.deepEqual(confirmTaskRevision(review, task, now + 1), change);
  assert.equal(confirmTaskRevision(review, task, now + 2), null);
});

test("an unchanged millisecond preserves the latest journal deadline without adding a false difference", () => {
  const same = { ...change, title: task.title, instructions: task.instructions, dueAt: task.due_at };
  const review = reviewTaskRevision(task, same, now);
  assert.equal(review.target, task);
  assert.deepEqual(review.change, same);
  assert.deepEqual(review.changes, []);
  assert.equal(review.dueAt, precise);
  assert.deepEqual(confirmTaskRevision(review, task, now), same);
  assert.equal(confirmTaskRevision(review, task, now), null);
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
  const target = { ...task, status: "pending", events: task.events.slice(0, -1) };
  for (const dueAt of [task.starts_at, task.ends_at]) {
    const edit = { ...change, dueAt, expectedStatus: target.status };
    const deadline = Date.parse(dueAt);
    const review = reviewTaskRevision(target, edit, deadline - 1);
    assert.deepEqual(confirmTaskRevision(review, target, deadline - 1), edit);
    for (const time of [deadline, deadline + 1, NaN, undefined]) {
      assert.equal(reviewTaskRevision(target, edit, time), null);
      const pending = reviewTaskRevision(target, edit, deadline - 1);
      assert.ok(pending);
      assert.equal(confirmTaskRevision(pending, target, time), null);
      assert.equal(confirmTaskRevision(pending, target, deadline - 1), null);
    }
  }
  for (const dueAt of ["2028-01-04T12:59:59.999Z", "2028-01-04T17:00:00.001Z", "invalid"]) {
    assert.equal(reviewTaskRevision(target, { ...change, dueAt, expectedStatus: target.status }, Date.parse(target.starts_at) - 2), null);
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

test("copies, discarded reviews and a replacement task cannot authorize a revision", () => {
  const review = reviewTaskRevision(task, change, now);
  assert.equal(confirmTaskRevision(null, task, now), null);
  assert.equal(confirmTaskRevision({ ...review }, task, now), null);
  assert.deepEqual(confirmTaskRevision(review, task, now), change);
  const replaced = reviewTaskRevision(task, change, now);
  assert.equal(confirmTaskRevision(replaced, { ...task }, now), null);
  assert.equal(confirmTaskRevision(replaced, task, now), null);
  const cancelled = reviewTaskRevision(task, change, now);
  cancelled.discard();
  assert.equal(confirmTaskRevision(cancelled, task, now), null);
});

test("a change in scope or instructions retires the review even if the same values return", () => {
  for (const patch of [
    { can_act: false }, { status: "pending" }, { version: 3 }, { id: task.assignment_id },
    { agent_sub: "Agent" }, { assignment_id: task.id }, { assignment_title: "Quart révisé" },
    { assignment_version: "9007199254740992" },
    { site_label: "Portail nord" }, { starts_at: "2028-01-04T13:00:00.001Z" },
    { ends_at: "2028-01-04T16:59:59.999Z" }, { ends_at: task.due_at },
    { title: "Autre entrée" }, { instructions: "Inspecter la porte." }, { due_at: "2028-01-04T14:00:00.124Z" }
  ]) {
    const target = { ...task };
    const prior = reviewTaskRevision(target, change, now);
    assert.ok(prior);
    Object.assign(target, patch);
    assert.equal(confirmTaskRevision(prior, target, now), null, Object.keys(patch)[0]);
    Object.assign(target, task);
    assert.equal(confirmTaskRevision(prior, target, now), null);
  }
});

test("a scoped assignment change or loss of the precise journal deadline requires another review", () => {
  for (const patch of [{ assignment_version: "8" }, { events: [] }, { events: null }, { events: [{}] },
    { events: undefined }]) {
    const target = { ...task, assignment_version: "7" };
    const review = reviewTaskRevision(target, change, now);
    assert.ok(review);
    Object.assign(target, patch);
    assert.equal(confirmTaskRevision(review, target, now), null);
  }
});

test("a same-version identical edit cannot reuse a review after a one-microsecond deadline change", () => {
  const target = structuredClone(task);
  const edit = { ...change, title: target.title, instructions: target.instructions, dueAt: target.due_at };
  const review = reviewTaskRevision(target, edit, now);
  assert.deepEqual(review.changes, []);
  target.events.at(-1).due_at = "2028-01-04T14:00:00.123457Z";
  assert.equal(confirmTaskRevision(review, target, now), null);
  target.events.at(-1).due_at = precise;
  assert.equal(confirmTaskRevision(review, target, now), null);
  const fresh = reviewTaskRevision(target, edit, now);
  assert.deepEqual(confirmTaskRevision(fresh, target, now), edit);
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
  const waiting = reviewTaskRevision(task, change, current());
  assert.ok(waiting);
  elapsed = Date.parse(change.dueAt) - now;
  assert.equal(confirmTaskRevision(waiting, task, current()), null);
  assert.equal(taskDeadline({ atEnd: true }, assignment, current()), task.ends_at);
  elapsed = Date.parse(task.ends_at) - now;
  assert.ok(Number.isNaN(current()));
  assert.equal(taskDeadline({ atEnd: true }, assignment, current()), null);
  for (const value of [0, Infinity, NaN, -1]) {
    assert.ok(Number.isNaN(supervisorTaskTime(task.ends_at, () => value)));
  }
  assert.ok(Number.isNaN(supervisorTaskTime("invalid", () => 1000)));
});
