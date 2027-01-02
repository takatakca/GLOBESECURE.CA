import test from "node:test";
import assert from "node:assert/strict";
import { reviewTaskCompletion, confirmTaskCompletion } from "../lib/site-task-review.mjs";
import { canKeepTaskEditor, taskEditorKey } from "../lib/site-task-suspension.mjs";

const id = n => "ac29e63d-f7b4-4627-83c2-" + String(n).padStart(12, "0");
const task = {
  id: id(2), assignment_id: id(1), assignment_title: "Quart de jour", site_label: "Entrée principale",
  starts_at: "2027-06-01T12:00:00.000Z", ends_at: "2027-06-01T20:00:00.000Z",
  title: "Portail", instructions: "Fermer le portail.", due_at: "2027-06-01T16:00:00.000Z",
  version: 2, status: "acknowledged", proof: "", overdue: false, can_act: true,
  shift_id: id(3), shift_started_at: "2027-06-01T12:00:00.123Z"
};
const raw = "  Portail fermé.\r\nSerrure vérifiée. ";
const normalized = "Portail fermé.\nSerrure vérifiée.";

test("a resumed editor can keep its note but must review it against the newly authorized page", () => {
  const before = reviewTaskCompletion(task, raw);
  const fresh = { ...task, overdue: true };
  assert.equal(canKeepTaskEditor({ tasks: [task] }, { tasks: [fresh] }, taskEditorKey(task), false), true);
  assert.equal(confirmTaskCompletion(before, fresh, raw), null);
  const again = reviewTaskCompletion(fresh, raw);
  assert.equal(confirmTaskCompletion(again, fresh, raw).proof, normalized);
});

test("completion reviews show the selected instructions and confirm only the normalized command once", () => {
  for (const [text, proof] of [["", ""], ["   ", ""], [raw, normalized], ["🔒".repeat(500), "🔒".repeat(500)]]) {
    const target = { ...task, overdue: true };
    const review = reviewTaskCompletion(target, text);
    assert.equal(review.target, target);
    assert.equal(review.details.title, task.title);
    assert.equal(review.details.instructions, task.instructions);
    const change = { action: "complete", taskId: task.id, version: task.version, shiftId: task.shift_id, proof };
    assert.deepEqual(review.change, change);
    assert.deepEqual(confirmTaskCompletion(review, target, text), change);
    assert.equal(confirmTaskCompletion(review, target, text), null);
  }
});

test("malformed proof and tasks without a current acknowledged shift cannot enter review", () => {
  for (const value of [null, 42, ["preuve"], "🔒".repeat(501), "a\0b", "a\tb", "a\rb", "\ud800", "\udfff"]) {
    assert.equal(reviewTaskCompletion(task, value), null);
  }
  for (const patch of [
    { status: "pending" }, { status: "completed" }, { can_act: false }, { proof: "déjà fourni" },
    { shift_id: null }, { shift_started_at: null }, { shift_started_at: "invalid" }
  ]) assert.equal(reviewTaskCompletion({ ...task, ...patch }, raw), null);
});

test("discard, a replacement snapshot or any raw edit retires confirmation even if the normalized proof agrees", () => {
  const cancelled = reviewTaskCompletion(task, raw);
  cancelled.discard();
  assert.equal(confirmTaskCompletion(cancelled, task, raw), null);
  for (const [target, value] of [[{ ...task }, raw], [task, normalized], [task, raw + " "], [task, "Autre preuve"]]) {
    const review = reviewTaskCompletion(task, raw);
    assert.equal(confirmTaskCompletion(review, target, value), null);
    assert.equal(confirmTaskCompletion(review, task, raw), null);
  }
});

test("the original task must still describe the same instructions, assignment and active shift", () => {
  for (const patch of [
    { id: id(4) }, { version: 3 }, { status: "pending" }, { can_act: false },
    { title: "Clôture" }, { instructions: "Vérifier le portail." }, { due_at: "2027-06-01T16:00:00.001Z" },
    { shift_id: id(5) }, { shift_started_at: "2027-06-01T12:00:00.124Z" },
    { assignment_id: id(6) }, { assignment_title: "Quart révisé" }, { site_label: "Entrée sud" },
    { starts_at: "2027-06-01T12:00:00.001Z" }, { ends_at: "2027-06-01T20:00:00.001Z" }
  ]) {
    const target = { ...task };
    const review = reviewTaskCompletion(target, raw);
    Object.assign(target, patch);
    assert.equal(confirmTaskCompletion(review, target, raw), null, Object.keys(patch)[0]);
    Object.assign(target, task);
    assert.equal(confirmTaskCompletion(review, target, raw), null);
  }
});
