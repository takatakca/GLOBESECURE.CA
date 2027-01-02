import test from "node:test";
import assert from "node:assert/strict";
import { validSiteTaskRows, validSiteTaskSnapshot } from "../lib/site-task-snapshot.mjs";

const id = n => "ac29e63d-f7b4-4627-83c2-" + String(n).padStart(12, "0");
const early = "2027-06-01T16:00:00.000Z";
const tied = new Date(early);
const later = "2027-06-01T12:00:00.001-04:00";
const assignment = {
  id: id(1), title: "Quart de jour", agent_sub: "agent", site_label: "Entrée principale",
  starts_at: "2027-06-01T12:00:00.000Z", ends_at: "2027-06-01T20:00:00.000Z", assignment_version: "0"
};

function task(n, due_at, status, can_act, supervisor) {
  const row = {
    id: id(n), assignment_id: assignment.id, assignment_title: assignment.title, site_label: assignment.site_label,
    starts_at: assignment.starts_at, ends_at: assignment.ends_at, title: "Portail", instructions: "Fermer le portail.",
    due_at, version: 1, status, proof: status === "completed" ? "Fermé." : "", overdue: false, can_act
  };
  if (!supervisor) return { ...row, shift_id: can_act ? id(99) : null, shift_started_at: can_act ? row.starts_at : null };
  const agent_sub = assignment.agent_sub;
  const event = {
    action: "create", version: row.version, title: row.title, instructions: row.instructions, proof: "",
    due_at: new Date(due_at).toISOString(), created_at: "2027-06-01T13:00:00.000Z", actor_sub: "supervisor"
  };
  const events = [event];
  if (status !== "pending") events.push({ ...event, action: "acknowledge", actor_sub: agent_sub });
  if (status === "completed") events.push({ ...event, action: "complete", actor_sub: agent_sub, proof: row.proof });
  return { ...row, agent_sub, events, events_truncated: false };
}

function check(tasks, supervisor, expected, assignments = [assignment]) {
  const data = { tasks, tasks_total: tasks.length, tasks_page: 1, tasks_next: null, tasks_truncated: false };
  if (supervisor) Object.assign(data, {
    assignments, assignments_total: assignments.length, assignments_page: 1, assignments_next: null,
    assignments_truncated: false
  });
  assert.equal(validSiteTaskRows(data, supervisor), expected);
  assert.equal(validSiteTaskSnapshot(data, supervisor, { tasks: [], assignments: [] }), expected);
}

test("supervisor deadlines rise among actionable rows and fall among historical rows", () => {
  const a = task(2, early, "acknowledged", true, true);
  const b = task(3, tied, "pending", true, true);
  const c = task(4, later, "pending", true, true);
  const d = task(5, later, "completed", false, true);
  const e = { ...task(6, early, "pending", false, true), assignment_id: id(77) };
  const f = task(7, tied, "completed", false, true);
  check([a, b, c, d, e, f], true, true);
  check([b, a, c, d, f, e], true, true);
  check([c, a], true, false);
  check([e, d], true, false);
  check([d, c], true, false);
});

for (const onShift of [true, false]) {
  test("agent deadlines rise separately before and after completion, on shift = " + onShift, () => {
    const a = task(2, early, "acknowledged", onShift, false);
    const b = task(3, tied, "pending", onShift, false);
    const c = task(4, later, "pending", onShift, false);
    const d = task(5, early, "completed", false, false);
    const e = task(6, tied, "completed", false, false);
    const f = task(7, later, "completed", false, false);
    check([a, b, c, d, e, f], false, true);
    check([b, a, c, e, d, f], false, true);
    check([c, a], false, false);
    check([f, d], false, false);
    check([d, c], false, false);
  });
}

test("directory order compares start instants without imposing a UUID order on millisecond ties", () => {
  const a = { ...assignment, starts_at: early };
  const b = { ...assignment, id: id(2), agent_sub: "other", starts_at: tied };
  const c = { ...assignment, id: id(3), agent_sub: "third", starts_at: later };
  check([], true, true, [a, b, c]);
  check([], true, true, [b, a, c]);
  check([], true, false, [a, c, b]);
  check([], true, false, [c, a]);
});
