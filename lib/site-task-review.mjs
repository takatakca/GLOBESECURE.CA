import { parseSiteTask } from "./site-tasks.mjs";
import { validTaskTime } from "./site-task-history.mjs";

// The task comes from the validated supervisor page. Use the same parser
// as the POST handler so whitespace and line endings match what gets saved.
export function reviewTaskRevision(task, change, now) {
  const input = parseSiteTask(change, "globesecure_supervisor");
  if (input?.action !== "revise" || task?.can_act !== true || input.taskId !== task.id ||
      input.version !== task.version || input.expectedStatus !== task.status ||
      !Number.isFinite(now) || !validTaskTime(task.starts_at) || !validTaskTime(task.ends_at) ||
      !validTaskTime(task.due_at)) return null;
  const due = Date.parse(input.dueAt);
  if (due <= now || due < Date.parse(task.starts_at) || due > Date.parse(task.ends_at)) return null;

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
