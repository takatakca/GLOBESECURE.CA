import { parseSiteTask, storedTaskInstructions } from "./site-tasks.mjs";
import { validTaskTime } from "./site-task-history.mjs";
import { validAssignmentVersion } from "./site-task-pages.mjs";
import { canKeepTaskEditor, taskEditorKey } from "./site-task-suspension.mjs";

const assignmentFields = ["id", "assignment_version", "title", "site_label", "agent_sub", "starts_at", "ends_at"];
const pendingCreations = new WeakSet();
const pendingCompletions = new WeakMap();

function futureDeadline(input, target, now) {
  if (!Number.isFinite(now) || !validTaskTime(target.starts_at) || !validTaskTime(target.ends_at)) return false;
  const due = Date.parse(input.dueAt);
  const start = Date.parse(target.starts_at);
  const end = Date.parse(target.ends_at);
  return start < end && due > now && due >= start && due <= end;
}

// Review the exact, normalized command. Only the assignment id and version
// go into the POST. The remaining labels are for the local review alone.
export function reviewTaskCreation(assignment, change, now) {
  const input = parseSiteTask(change, "globesecure_supervisor");
  if (input?.action !== "create" || input.assignmentId !== assignment?.id ||
      !validAssignmentVersion(input.assignmentVersion) || input.assignmentVersion !== assignment.assignment_version ||
      !assignmentFields.every(field => typeof assignment[field] === "string" && assignment[field].trim()) ||
      !futureDeadline(input, assignment, now)) return null;
  const details = Object.fromEntries(assignmentFields.map(field => [field, assignment[field]]));
  const review = Object.freeze({
    target: assignment, details: Object.freeze(details), change: Object.freeze(input),
    discard() { pendingCreations.delete(review); }
  });
  pendingCreations.add(review);
  return review;
}

export function confirmTaskCreation(review, assignment, now) {
  if (!pendingCreations.delete(review) || review.target !== assignment ||
      !assignmentFields.every(field => assignment[field] === review.details[field]) ||
      !futureDeadline(review.change, assignment, now)) return null;
  return review.change;
}

// An overdue task can still be completed during its authorized shift.
// The panel checks the server-based access window again at save time.
export function reviewTaskCompletion(task, rawProof) {
  if (typeof rawProof !== "string" || task?.status !== "acknowledged" || task.can_act !== true ||
      task.proof !== "" || !validTaskTime(task.shift_started_at) ||
      !storedTaskInstructions(task.title, task.instructions)) return null;
  const change = parseSiteTask({
    action: "complete", taskId: task.id, version: task.version, shiftId: task.shift_id, proof: rawProof
  }, "globesecure_agent");
  if (!change) return null;
  const details = Object.freeze({ ...task });
  const review = Object.freeze({
    target: task, details, change: Object.freeze(change),
    discard() { pendingCompletions.delete(review); }
  });
  pendingCompletions.set(review, rawProof);
  return review;
}

export function confirmTaskCompletion(review, task, rawProof) {
  const original = pendingCompletions.get(review);
  if (!pendingCompletions.delete(review) || review.target !== task || original !== rawProof ||
      task.can_act !== true || task.proof !== "" ||
      !canKeepTaskEditor({ tasks: [review.details] }, { tasks: [task] }, taskEditorKey(review.details), false)) return null;
  return review.change;
}

// The task comes from the validated supervisor page. Use the same parser
// as the POST handler so whitespace and line endings match what gets saved.
export function reviewTaskRevision(task, change, now) {
  const input = parseSiteTask(change, "globesecure_supervisor");
  if (input?.action !== "revise" || task?.can_act !== true || input.taskId !== task.id ||
      input.version !== task.version || input.expectedStatus !== task.status ||
      !futureDeadline(input, task, now) || !validTaskTime(task.due_at)) return null;
  const due = Date.parse(input.dueAt);

  // When the input echoes the stored millisecond the database keeps the
  // full timestamp. Show that same instant, including any extra digits.
  const previous = task.events?.at(-1)?.due_at ?? task.due_at;
  if (!validTaskTime(previous) || Date.parse(previous) !== Date.parse(task.due_at)) return null;
  const dueAt = due === Date.parse(previous) ? previous : input.dueAt;
  const changes = [];
  for (const field of ["title", "instructions", "due_at"]) {
    const before = field === "due_at" ? previous : task[field];
    const after = field === "due_at" ? dueAt : input[field];
    if (before !== after) changes.push({ field, before, after });
  }
  return Object.freeze({ target: task, change: Object.freeze(input), changes, dueAt });
}

// Reloading after a suspension replaces the snapshot, even when the
// editor can safely keep its fields. Require another review in that case.
export function confirmTaskRevision(review, task, now) {
  if (!review || review.target !== task) return null;
  return reviewTaskRevision(task, review.change, now)?.change ?? null;
}
