import { validAssignmentId } from "./assignments.mjs";

const statuses = ["pending", "acknowledged", "completed"];
const eventKeys = ["version", "action", "actor_sub", "title", "instructions", "due_at", "proof", "created_at"];
const historyKeys = ["taskId", "version", "status", "before", "events", "has_more"];

function exact(value, keys) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

// Version alone does not change on acknowledgement or completion.
function boundary({ taskId, version, status, before }) {
  if (!validAssignmentId(taskId) || !Number.isInteger(version) || version < 1 || version > 2147483647 ||
      !statuses.includes(status) || typeof before !== "string") return null;
  const parts = /^([1-9]\d{0,9})\.(revise|acknowledge|complete)$/.exec(before);
  if (!parts) return null;
  const n = Number(parts[1]);
  const action = parts[2];
  if (n > version || (action === "revise" && n === 1) ||
      (action === "acknowledge" && n === version && status === "pending") ||
      (action === "complete" && (n !== version || status !== "completed"))) return null;
  return { version: n, action };
}

export function parseTaskHistory(params) {
  if (params.size !== 4 || !/^[1-9]\d{0,9}$/.test(params.get("version"))) return null;
  const query = {
    taskId: params.get("history")?.toLowerCase(), version: Number(params.get("version")),
    status: params.get("status"), before: params.get("before"),
  };
  return boundary(query) ? query : null;
}

function precedes(event, next) {
  if (next.action === "revise") return event.version + 1 === next.version && event.action !== "complete";
  if (event.version !== next.version) return false;
  if (next.action === "complete") return event.action === "acknowledge";
  return next.action === "acknowledge" && ["create", "revise"].includes(event.action);
}

export function validTaskTime(value) {
  if (typeof value !== "string" || value.startsWith("0000-") ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return false;
  const calendar = Date.parse(value.slice(0, 19) + "Z");
  return Number.isFinite(calendar) && new Date(calendar).toISOString().slice(0, 19) === value.slice(0, 19) &&
    Number.isFinite(Date.parse(value));
}

function validEvent(event) {
  if (!exact(event, eventKeys) || !Number.isInteger(event.version) || event.version < 1 ||
      !["create", "revise", "acknowledge", "complete"].includes(event.action) ||
      (event.action === "create" && event.version !== 1) ||
      (event.action === "revise" && event.version === 1)) return false;
  if (![event.title, event.instructions, event.actor_sub].every(text => typeof text === "string" && text.trim()) ||
      typeof event.proof !== "string" || (event.action !== "complete" && event.proof !== "")) return false;
  return validTaskTime(event.created_at) && validTaskTime(event.due_at);
}

function belongsToAgent(event, agent) {
  return !["acknowledge", "complete"].includes(event.action) || event.actor_sub === agent;
}

// JSONB retains PostgreSQL microseconds. Date.parse compares offsets and
// milliseconds, so compare the remaining three fractional digits too.
function submillis(value) {
  return (value.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0").slice(3);
}

function sameDeadline(left, right) {
  return Date.parse(left) === Date.parse(right) && submillis(left) === submillis(right);
}

function sameInstructions(event, newer) {
  return event.title === newer.title && event.instructions === newer.instructions &&
    sameDeadline(event.due_at, newer.due_at);
}

// Compare adjacent events from a validated journal. An acknowledgement
// carries the exact instruction version that was read. It can therefore
// stand in for the previous revision even at a page boundary.
export function taskRevision(previous, revision) {
  if (revision?.action !== "revise" || !validEvent(previous) || !validEvent(revision) ||
      !precedes(previous, revision)) return null;
  const changes = [];
  for (const field of ["title", "instructions", "due_at"]) {
    const before = previous[field];
    const after = revision[field];
    if (field === "due_at" ? sameDeadline(before, after) : before === after) continue;
    changes.push({ field, before, after });
  }
  return { from: previous.version, to: revision.version, changes };
}

// The task row is the current state. Its attached journal runs oldest first
// and may start midway through a version when there are more than 20 events.
export function matchesRecentEvents(task) {
  const { events, events_truncated, version, status } = task;
  if (!Array.isArray(events) || !events.length || events.length > 20 ||
      (events_truncated && events.length !== 20)) return false;
  const action = status === "completed" ? "complete" : status === "acknowledged" ? "acknowledge"
    : version === 1 ? "create" : "revise";
  let next = null;
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (!validEvent(event) || (next && !precedes(event, next))) return false;
    if (!next && (event.action !== action || event.version !== version || event.proof !== task.proof)) return false;
    if (!belongsToAgent(event, task.agent_sub)) return false;
    if (next && event.version === next.version && !sameInstructions(event, next)) return false;
    // The current task row is a pg Date (or its millisecond serialization).
    if (!next && (event.title !== task.title || event.instructions !== task.instructions ||
        Date.parse(event.due_at) !== new Date(task.due_at).getTime())) return false;
    next = event;
  }
  return events_truncated === (next.action !== "create");
}

export function validTaskHistory(data, query, context) {
  if (!query || !exact(data, historyKeys) ||
      !["taskId", "version", "status", "before"].every(key => data[key] === query[key]) ||
      !Array.isArray(data.events) || !data.events.length || data.events.length > 20 ||
      (data.has_more && data.events.length !== 20)) return false;
  const expected = boundary(query);
  if (!expected) return false;
  // Both the store and the browser supply their own boundary event. It
  // never travels in the URL and is not repeated in the response.
  const { agent, anchor } = context ?? {};
  if (typeof agent !== "string" || !agent.trim() || !validEvent(anchor) ||
      anchor.version !== expected.version || anchor.action !== expected.action ||
      !belongsToAgent(anchor, agent)) return false;
  let next = anchor;
  for (let i = data.events.length - 1; i >= 0; i--) {
    const event = data.events[i];
    if (!validEvent(event) || !precedes(event, next)) return false;
    if (!belongsToAgent(event, agent)) return false;
    if (event.version === next.version && !sameInstructions(event, next)) return false;
    next = event;
  }
  return data.has_more === (next.action !== "create");
}
