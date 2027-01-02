import { validAssignmentId as validId, MAX_SHIFT_HOURS } from "./assignments.mjs";
import {
  allowedTaskFilter, assignmentKey, siteTaskRange, validAssignmentVersion, validSiteTaskPage, validTaskFilter, validTaskScope
} from "./site-task-pages.mjs";
import { matchesRecentEvents, validTaskTime } from "./site-task-history.mjs";

const summary = ["id", "assignment_id", "assignment_title", "site_label", "starts_at", "ends_at",
  "title", "instructions", "due_at", "version", "status", "proof", "overdue", "can_act"];
const agentTask = [...summary, "shift_id", "shift_started_at"];
const supervisorTask = [...summary, "agent_sub", "events", "events_truncated"];
const selectedTask = [...supervisorTask, "assignment_version"];
const inactiveTask = [...supervisorTask, "inactive_reason"];
export const inactiveReasons = {
  ended: "La fin prévue de l’affectation est passée.",
  cancelled: "L’affectation a été annulée.",
  site_inactive: "Le site est actuellement inactif.",
  changed: "L’affectation a changé depuis la création de cette tâche."
};
const assignment = ["id", "title", "site_label", "agent_sub", "starts_at", "ends_at", "assignment_version"];
const page = ["tasks", "tasks_next", "tasks_page", "tasks_total", "tasks_truncated"];
const directory = [...page, "assignments", "assignments_next", "assignments_page", "assignments_total", "assignments_truncated"];

function exact(row, keys) {
  return row && typeof row === "object" && !Array.isArray(row) &&
    Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key));
}

// pg returns Date for selected timestamptz columns and strings in JSONB.
function time(value) {
  if (value instanceof Date) return value.getTime();
  return validTaskTime(value) ? Date.parse(value) : NaN;
}

function text(value, min, max) {
  if (typeof value !== "string" || value.length > max * 2 || !value.trim()) return false;
  const length = [...value].length;
  return length >= min && length <= max;
}

function period(row) {
  const elapsed = time(row.ends_at) - time(row.starts_at);
  return validId(row.id) && text(row.site_label, 3, 180) && elapsed > 0 && elapsed <= MAX_SHIFT_HOURS * 3600000;
}

function validChoice(row) {
  if (!exact(row, assignment) || !period(row) || !text(row.title, 5, 140) || !text(row.agent_sub, 1, 200)) return false;
  return validAssignmentVersion(row.assignment_version);
}

// Mirror the two ORDER BY clauses in site-task-store. A task still belongs
// with unfinished work when the agent has no open shift. Only supervisors
// see read-only history ordered from the latest deadline to the earliest.
function orderedTasks(previous, current, supervisor) {
  const wasFirst = supervisor ? previous.can_act : previous.status !== "completed";
  const isFirst = supervisor ? current.can_act : current.status !== "completed";
  if (wasFirst !== isFirst) return wasFirst;
  const before = time(previous.due_at);
  const after = time(current.due_at);
  // PostgreSQL sorts submillisecond differences before UUIDs. The public
  // timestamps lose that precision, so a tie cannot establish an id order.
  return supervisor && !isFirst ? before >= after : before <= after;
}

function validTask(row, supervisor, filter, selected) {
  const fields = !supervisor ? agentTask : selected ? selectedTask : filter === "inactive" ? inactiveTask : supervisorTask;
  if (!exact(row, fields) || !period(row) ||
      !validId(row.assignment_id) || !text(row.assignment_title, 5, 140) ||
      !text(row.title, 3, 140) || !text(row.instructions, 5, 2000) ||
      !Number.isInteger(row.version) || row.version < 1 || row.version > 2147483647 ||
      !["pending", "acknowledged", "completed"].includes(row.status) ||
      typeof row.can_act !== "boolean" || typeof row.overdue !== "boolean") return false;
  const due = time(row.due_at);
  if (!(due >= time(row.starts_at) && due <= time(row.ends_at))) return false;
  if (row.status === "completed") {
    if (row.can_act || row.overdue || (row.proof !== "" && !text(row.proof, 1, 500))) return false;
  } else if (row.proof !== "") return false;
  if (supervisor) {
    if (filter === "inactive" && (row.can_act || row.status === "completed" ||
        typeof row.inactive_reason !== "string" || !Object.hasOwn(inactiveReasons, row.inactive_reason))) return false;
    return text(row.agent_sub, 1, 200) && (!row.overdue || row.can_act) && matchesRecentEvents(row);
  }
  return row.can_act ? validId(row.shift_id) && Number.isFinite(time(row.shift_started_at))
    : row.shift_id === null && row.shift_started_at === null;
}

// Enforce role separation both before sending a list and before rendering it.
export function validSiteTaskRows(data, supervisor, filter, scope) {
  if (typeof supervisor !== "boolean" || !allowedTaskFilter(filter, supervisor) || !validTaskFilter(data, filter)) return false;
  const expected = supervisor ? [...directory] : [...page];
  if (filter !== undefined) expected.push("tasks_filter");
  if (scope !== undefined) {
    if (!supervisor || !validTaskScope(scope, filter) || data.tasks_scope !== scope) return false;
    expected.push("tasks_scope");
  }
  if (!exact(data, expected) || !siteTaskRange(data, "tasks")) return false;
  const choices = new Map();
  if (supervisor) {
    if (!siteTaskRange(data, "assignments")) return false;
    let previousStart = -Infinity;
    for (const row of data.assignments) {
      if (!validChoice(row) || choices.has(row.id)) return false;
      const start = time(row.starts_at);
      if (start < previousStart) return false;
      previousStart = start;
      choices.set(row.id, row);
    }
  }
  const selected = scope === undefined ? null : choices.get(scope.split(":")[0]);
  if (scope !== undefined && (!selected || assignmentKey(selected) !== scope)) return false;
  const ids = new Set();
  let open, previous;
  for (const task of data.tasks) {
    if (!validTask(task, supervisor, filter, selected) || ids.has(task.id)) return false;
    if (previous && !orderedTasks(previous, task, supervisor)) return false;
    previous = task;
    ids.add(task.id);
    if (supervisor) {
      if ((filter === "open" && !task.can_act) || (filter === "overdue" && !task.overdue) ||
          (filter === "completed" && task.status !== "completed")) return false;
      // The creation directory is paged separately. Historical snapshots
      // remain readable when the current assignment has changed.
      const choice = choices.get(task.assignment_id);
      if (selected && (choice !== selected || task.assignment_version !== selected.assignment_version ||
          (!task.can_act && task.status !== "completed"))) return false;
      if ((selected || task.can_act) && choice && (choice.agent_sub !== task.agent_sub ||
          choice.title !== task.assignment_title || choice.site_label !== task.site_label ||
          time(choice.starts_at) !== time(task.starts_at) || time(choice.ends_at) !== time(task.ends_at))) return false;
    } else {
      // Agents can still read current assignments before clocking in.
      // Filtering does not change whether an action is permitted.
      if ((filter === "pending" && task.status !== "pending") ||
          (filter === "acknowledged" && task.status !== "acknowledged") ||
          (filter === "done" && task.status !== "completed") ||
          (filter === "late" && !task.overdue)) return false;
      if (task.status === "completed") continue;
      if (open && (open.shift_id !== task.shift_id ||
          (task.can_act && time(open.shift_started_at) !== time(task.shift_started_at)))) return false;
      open = task;
    }
  }
  return true;
}

export function validSiteTaskSnapshot(data, supervisor, paths) {
  return validSiteTaskRows(data, supervisor, paths?.filter, paths?.scope) && Array.isArray(paths?.tasks) &&
    validSiteTaskPage(data, "tasks", paths.tasks, paths.filter, paths.scope) && (!supervisor ||
      (Array.isArray(paths.assignments) && validSiteTaskPage(data, "assignments", paths.assignments)));
}
