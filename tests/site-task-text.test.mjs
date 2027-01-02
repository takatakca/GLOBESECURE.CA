import test from "node:test";
import assert from "node:assert/strict";
import { parseSiteTask, taskTextState } from "../lib/site-tasks.mjs";
import { reviewTaskCompletion, reviewTaskCreation, reviewTaskRevision } from "../lib/site-task-review.mjs";

const id = n => "ac29e63d-f7b4-4627-83c2-" + String(n).padStart(12, "0");
const assignment = {
  id: id(1), title: "Quart de jour", agent_sub: "agent", site_label: "Portail sud",
  starts_at: "2028-02-29T12:00:00.000Z", ends_at: "2028-02-29T20:00:00.000Z", assignment_version: "0"
};
const now = Date.parse(assignment.starts_at);
const draft = {
  action: "create", assignmentId: assignment.id, assignmentVersion: assignment.assignment_version,
  title: "Portail", instructions: "Fermer le portail.", dueAt: assignment.ends_at
};
const complete = { action: "complete", taskId: id(2), version: 1, shiftId: id(3) };
const task = {
  id: complete.taskId, version: complete.version, shift_id: complete.shiftId, shift_started_at: assignment.starts_at,
  assignment_id: assignment.id, assignment_title: assignment.title, site_label: assignment.site_label,
  starts_at: assignment.starts_at, ends_at: assignment.ends_at, due_at: draft.dueAt,
  title: draft.title, instructions: draft.instructions, status: "acknowledged", can_act: true, proof: "", overdue: false
};

function check(field, raw, expected) {
  const state = taskTextState(field, raw);
  assert.deepEqual(state, expected);
  const agent = field === "proof";
  const input = { ...(agent ? complete : draft), [field]: raw };
  const parsed = parseSiteTask(input, agent ? "globesecure_agent" : "globesecure_supervisor");
  const review = agent ? reviewTaskCompletion(task, raw) : reviewTaskCreation(assignment, input, now);
  if (state.issue) {
    assert.equal(parsed, null);
    assert.equal(review, null);
  } else {
    assert.equal(parsed[field], state.value);
    assert.deepEqual(review.change, parsed);
    review.discard();
  }
}

for (const [field, min, max] of [["title", 3, 140], ["instructions", 5, 2000], ["proof", 0, 500]]) {
  test(field + " counts trimmed Unicode code points at both limits", () => {
    for (const length of new Set([0, Math.max(0, min - 1), min, max, max + 1])) {
      const value = "🔒".repeat(length);
      const issue = length < min ? "short" : length > max ? "long" : null;
      check(field, " \u00a0" + value + "  ", { min, max, length, value: issue ? null : value, issue });
    }
  });

  test(field + " rejects controls and isolated surrogate units before trimming", () => {
    for (const bad of ["\tPortail", "Portail\r", "Port\0ail", "Portail\u007f", "Portail\ud800", "\udfffPortail"]) {
      check(field, bad, { min, max, length: [...bad.trim()].length, value: null, issue: "control" });
    }
  });
}

test("unknown fields and non-text values do not produce a counter", () => {
  for (const field of ["", "description", "constructor", ["title"]]) assert.equal(taskTextState(field, "Portail"), null);
  for (const value of [null, undefined, 0, ["Portail"]]) assert.equal(taskTextState("proof", value), null);
});

test("a revision preserves the last pasted character and refuses an overlong edit without clipping it", () => {
  const change = {
    action: "revise", taskId: task.id, version: task.version, expectedStatus: task.status,
    title: "🔑".repeat(139) + "A", instructions: "🔒".repeat(1999) + "B", dueAt: task.due_at
  };
  const review = reviewTaskRevision(task, change, now);
  assert.deepEqual(review.change, change);
  assert.deepEqual(review.changes.map(item => item.after), [change.title, change.instructions]);
  for (const field of ["title", "instructions"]) {
    const edited = Object.freeze({ ...change, [field]: change[field] + "C" });
    assert.equal(reviewTaskRevision(task, edited, now), null);
    assert.equal(edited[field].at(-1), "C");
  }
});

test("pasted line endings count once in multiline text and combining marks remain separate", () => {
  check("title", " e\u0301🔒 ", { min: 3, max: 140, length: 3, value: "e\u0301🔒", issue: null });
  for (const [field, min, max] of [["instructions", 5, 2000], ["proof", 0, 500]]) {
    check(field, " \r\nA🔒\r\ne\u0301\r\n ", { min, max, length: 5, value: "A🔒\ne\u0301", issue: null });
  }
  for (const separator of ["\n", "\r\n", "\u2028", "\u2029"]) {
    check("title", "Portail" + separator, { min: 3, max: 140, length: 7, value: null, issue: "control" });
  }
  assert.equal(parseSiteTask(complete, "globesecure_agent").proof, taskTextState("proof", "").value);
});
