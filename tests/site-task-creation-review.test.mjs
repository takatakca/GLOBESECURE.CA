import test from "node:test";
import assert from "node:assert/strict";
import { reviewTaskCreation, confirmTaskCreation } from "../lib/site-task-review.mjs";

const now = Date.parse("2028-01-04T12:00:00.000Z");
const otherId = "123e4567-e89b-42d3-a456-426614174002";
const assignment = {
  id: "123e4567-e89b-42d3-a456-426614174001", assignment_version: "9007199254740993",
  title: "Quart de jour", site_label: "Entrée nord", agent_sub: "fixture-agent",
  starts_at: "2028-01-04T13:00:00.123Z", ends_at: "2028-01-04T17:00:00.456Z"
};
const change = {
  action: "create", assignmentId: assignment.id, assignmentVersion: assignment.assignment_version,
  title: "Portail", instructions: "Fermer la porte.\nVérifier la serrure.", dueAt: "2028-01-04T15:00:00.000Z"
};

test("creation confirms the original normalized instructions exactly once", () => {
  const draft = { ...change, title: "  Portail ", instructions: " Fermer la porte.\r\nVérifier la serrure. ",
    dueAt: "2028-01-04T15:00Z" };
  const review = reviewTaskCreation(assignment, draft, now);
  assert.equal(review.target, assignment);
  assert.ok(Object.isFrozen(review.change));
  assert.deepEqual(review.change, change);
  draft.title = "Autre tâche";
  assert.deepEqual(confirmTaskCreation(review, assignment, now + 1), change);
  assert.equal(confirmTaskCreation(review, assignment, now + 2), null);
});

test("returning to the form retires the old confirmation and keeps labels out of the payload", () => {
  const first = reviewTaskCreation(assignment, change, now);
  assert.ok(Object.isFrozen(first.details));
  assert.deepEqual(first.details, assignment);
  first.discard();
  first.discard();
  assert.equal(confirmTaskCreation(first, assignment, now), null);
  const next = reviewTaskCreation(assignment, { ...change, title: "Portail nord" }, now);
  assert.equal(confirmTaskCreation({ ...next }, assignment, now), null);
  assert.deepEqual(confirmTaskCreation(next, assignment, now), { ...change, title: "Portail nord" });
});

test("both assignment boundaries are inclusive but confirmation must precede the exact deadline", () => {
  for (const dueAt of [assignment.starts_at, assignment.ends_at]) {
    const input = { ...change, dueAt };
    const deadline = Date.parse(dueAt);
    const review = reviewTaskCreation(assignment, input, deadline - 1);
    assert.deepEqual(confirmTaskCreation(review, assignment, deadline - 1), input);
    for (const late of [deadline, deadline + 1, NaN]) {
      assert.equal(reviewTaskCreation(assignment, input, late), null);
      const pending = reviewTaskCreation(assignment, input, now);
      assert.equal(confirmTaskCreation(pending, assignment, late), null);
      assert.equal(confirmTaskCreation(pending, assignment, now), null);
    }
  }
  for (const dueAt of ["2028-01-04T13:00:00.122Z", "2028-01-04T17:00:00.457Z"]) {
    assert.equal(reviewTaskCreation(assignment, { ...change, dueAt }, now), null);
  }
});

test("only a valid creation for the displayed assignment and its exact version can be reviewed", () => {
  for (const patch of [
    { assignmentId: otherId }, { assignmentVersion: "9007199254740992" }, { assignmentVersion: 1 },
    { action: "revise" }, { title: "ab" }, { instructions: "" }, { proof: "unexpected" }, { dueAt: "invalid" }
  ]) assert.equal(reviewTaskCreation(assignment, { ...change, ...patch }, now), null);
  assert.equal(reviewTaskCreation(null, change, now), null);
});

test("a cloned assignment after resuming or an in-place change consumes the pending confirmation", () => {
  const resumed = reviewTaskCreation(assignment, change, now);
  assert.equal(confirmTaskCreation(resumed, { ...assignment }, now), null);
  assert.equal(confirmTaskCreation(resumed, assignment, now), null);
  for (const patch of [
    { id: otherId }, { assignment_version: "9007199254740992" }, { title: "Quart révisé" },
    { site_label: "Entrée sud" }, { agent_sub: "fixture-Agent" },
    { starts_at: "2028-01-04T13:00:00.124Z" }, { ends_at: "2028-01-04T17:00:00.455Z" }
  ]) {
    const target = { ...assignment };
    const review = reviewTaskCreation(target, change, now);
    Object.assign(target, patch);
    assert.equal(confirmTaskCreation(review, target, now), null, Object.keys(patch)[0]);
    Object.assign(target, assignment);
    assert.equal(confirmTaskCreation(review, target, now), null);
  }
});
