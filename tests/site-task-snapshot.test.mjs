import test from "node:test";
import assert from "node:assert/strict";
import { validSiteTaskRows, validSiteTaskSnapshot } from "../lib/site-task-snapshot.mjs";

const id = n => "ac29e63d-f7b4-4627-83c2-" + String(n).padStart(12, "0");
const paths = { tasks: [], assignments: [] };
const assignment = {
  id: id(1), title: "Quart de jour", agent_sub: "agent", site_label: "Entrée principale",
  starts_at: "2026-06-01T12:00:00.000Z", ends_at: "2026-06-01T20:00:00.000Z",
  assignment_version: "9007199254740993",
};
const task = {
  id: id(2), assignment_id: assignment.id, assignment_title: assignment.title,
  site_label: assignment.site_label, starts_at: assignment.starts_at, ends_at: assignment.ends_at,
  title: "Portail", instructions: "Fermer le portail.", due_at: "2026-06-01T16:00:00.000Z",
  version: 2, status: "acknowledged", proof: "", overdue: false, can_act: true,
};
const onShift = { ...task, shift_id: id(3), shift_started_at: task.starts_at };
const offShift = { ...task, shift_id: null, shift_started_at: null, can_act: false };
const event = {
  action: "revise", version: 2, title: task.title, instructions: task.instructions, proof: "",
  due_at: "2026-06-01T12:00:00-04:00", created_at: "2026-06-01T09:00:00.123456-04:00", actor_sub: "supervisor",
};
const created = { ...event, version: 1, action: "create", instructions: "Ouvrir le portail." };
const acknowledged = { ...event, action: "acknowledge", actor_sub: assignment.agent_sub };
const completed = { ...acknowledged, action: "complete", proof: "Fermé." };
const reviewed = { ...task, agent_sub: assignment.agent_sub, events: [created, event, acknowledged], events_truncated: false };
const done = { ...reviewed, status: "completed", can_act: false, proof: completed.proof, events: [...reviewed.events, completed] };
const agent = (tasks = [onShift]) => ({
  tasks, tasks_total: tasks.length, tasks_page: 1, tasks_next: null, tasks_truncated: false,
});
const supervisor = (tasks = [reviewed], assignments = [assignment]) => ({
  ...agent(tasks), assignments, assignments_total: assignments.length,
  assignments_page: 1, assignments_next: null, assignments_truncated: false,
});
const valid = (data, role = false) => validSiteTaskSnapshot(data, role, paths);

test("each role requires its own independent totals and only supervisors receive assignment counts", () => {
  assert.equal(valid({ ...agent([]), assignments_total: 0 }), false);
  assert.equal(validSiteTaskRows({ ...agent(), assignments_total: 1 }, false), false);
  for (const [data, role, key] of [
    [agent(), false, "tasks_total"], [supervisor(), true, "tasks_total"],
    [supervisor([], [assignment]), true, "assignments_total"]
  ]) {
    assert.equal(valid(data, role), true);
    const omitted = { ...data };
    delete omitted[key];
    assert.equal(valid(omitted, role), false);
    assert.equal(validSiteTaskRows(omitted, role), false);
    for (const wrong of [0, 2, -1, "1", null, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      assert.equal(validSiteTaskRows({ ...data, [key]: wrong }, role), false);
      assert.equal(valid({ ...data, [key]: wrong }, role), false);
    }
  }
  const choicesOnly = supervisor([]);
  assert.equal(valid(choicesOnly, true), true);
  assert.equal(valid({ ...choicesOnly, tasks_total: 1 }, true), false);
  assert.equal(valid({ ...choicesOnly, assignments_total: 0 }, true), false);
});

test("supervisor filter identity is required even when the task list is empty", () => {
  const empty = supervisor([]);
  const filtered = { ...empty, tasks_filter: "open" };
  const selection = { ...paths, filter: "open" };
  assert.equal(validSiteTaskSnapshot(filtered, true, selection), true);
  assert.equal(validSiteTaskRows(empty, true, "open"), false);
  assert.equal(validSiteTaskRows(filtered, true), false);
  assert.equal(validSiteTaskRows(filtered, true, "overdue"), false);
  assert.equal(validSiteTaskSnapshot(filtered, true, paths), false);
  assert.equal(validSiteTaskSnapshot(empty, true, selection), false);
  assert.equal(validSiteTaskSnapshot({ ...filtered, tasks_filter: "completed" }, true, selection), false);
  assert.equal(validSiteTaskSnapshot({ ...agent([]), tasks_filter: "open" }, false, selection), false);
  assert.equal(validSiteTaskRows(agent([]), false, "open"), false);
});

test("even an empty scoped list requires the exact assignment version in the supervisor directory", () => {
  const scope = assignment.id + ":" + assignment.assignment_version;
  const selection = { ...paths, scope };
  const empty = { ...supervisor([]), tasks_scope: scope };
  const stale = { ...assignment, assignment_version: "9007199254740992" };
  assert.equal(validSiteTaskSnapshot(empty, true, selection), true);
  assert.equal(validSiteTaskRows(empty, true, undefined, scope), true);
  assert.equal(validSiteTaskRows(empty, true), false);
  assert.equal(validSiteTaskRows(supervisor([]), true, undefined, scope), false);
  assert.equal(validSiteTaskRows({ ...empty, tasks_filter: "inactive" }, true, "inactive", scope), false);
  assert.equal(validSiteTaskRows({ ...agent([]), tasks_scope: scope }, false, undefined, scope), false);
  for (const patch of [{ assignments: [], assignments_total: 0 }, { assignments: [stale] },
    { assignments: [{ ...assignment, id: id(9) }] },
    { tasks_scope: assignment.id + ":" + stale.assignment_version }]) {
    assert.equal(validSiteTaskSnapshot({ ...empty, ...patch }, true, selection), false);
  }
});

test("scoped tasks retain the selected assignment metadata even after completion", () => {
  const { assignment_version } = assignment;
  const scope = assignment.id + ":" + assignment_version;
  const open = { ...reviewed, assignment_version };
  const overdue = { ...open, overdue: true };
  const finished = { ...done, assignment_version, id: id(4) };
  const other = { ...assignment, id: id(5) };
  for (const [filter, rows] of [
    [undefined, [open, finished]], ["open", [open]], ["overdue", [overdue]], ["completed", [finished]]
  ]) {
    const data = { ...supervisor(rows, [other, assignment]), tasks_scope: scope,
      ...(filter ? { tasks_filter: filter } : {}) };
    const selection = { ...paths, scope, filter };
    assert.equal(validSiteTaskRows(data, true, filter, scope), true);
    assert.equal(validSiteTaskSnapshot(data, true, selection), true);
    assert.equal(validSiteTaskSnapshot({ ...data, tasks_total: rows.length + 1 }, true, selection), false);
    const last = rows.at(-1);
    for (const patch of [
      { assignment_id: other.id }, { assignment_version: "9007199254740992" }, { assignment_version: 1 },
      { assignment_title: "Nouveau quart" }, { site_label: "Entrée sud" },
      { starts_at: "2026-06-01T12:01:00.000Z" }, { ends_at: "2026-06-01T20:01:00.000Z" }
    ]) {
      const mixed = { ...data, tasks: [...rows.slice(0, -1), { ...last, ...patch }] };
      assert.equal(validSiteTaskRows(mixed, true, filter, scope), false);
      assert.equal(validSiteTaskSnapshot(mixed, true, selection), false);
    }
    assert.equal(validSiteTaskSnapshot({ ...data, assignments: [other, { ...assignment, agent_sub: "other" }] },
      true, selection), false);
  }
  const check = row => validSiteTaskRows({ ...supervisor([row]), tasks_scope: scope }, true, undefined, scope);
  assert.equal(check(reviewed), false);
  assert.equal(check(done), false);
  assert.equal(check({ ...open, can_act: false }), false);
  assert.equal(valid(supervisor([open]), true), false);
  assert.equal(valid(agent([{ ...onShift, assignment_version }])), false);
  const next = { ...supervisor([open]), tasks_scope: scope, tasks_filter: "open", tasks_page: 2, tasks_total: 101 };
  const later = cursor => validSiteTaskSnapshot(next, true, { ...paths, scope, filter: "open", tasks: [cursor] });
  assert.equal(later(scope + ":open:2." + id(8)), true);
  assert.equal(later("open:2." + id(8)), false);
  assert.equal(later(scope + ":open:2." + open.id), false);
});

test("every task must belong to the requested supervisor list", () => {
  const late = { ...reviewed, id: id(4), overdue: true };
  const frozen = { ...reviewed, id: id(5), can_act: false };
  const finished = { ...done, id: id(6) };
  assert.equal(valid(supervisor([late, reviewed, frozen, finished]), true), true);
  for (const [filter, matching, mismatches] of [
    ["open", [late, reviewed], [frozen, finished]],
    ["overdue", [late], [reviewed, frozen, finished]],
    ["completed", [finished], [late, reviewed, frozen]],
    ["inactive", [{ ...frozen, inactive_reason: "changed" }], [late, reviewed, finished]],
  ]) {
    const data = { ...supervisor(matching), tasks_filter: filter };
    const selection = { ...paths, filter };
    assert.equal(validSiteTaskRows(data, true, filter), true);
    assert.equal(validSiteTaskSnapshot(data, true, selection), true);
    for (const extra of mismatches) {
      const mixed = { ...data, tasks: [...matching, extra], tasks_total: matching.length + 1 };
      assert.equal(validSiteTaskRows(mixed, true, filter), false);
      assert.equal(validSiteTaskSnapshot(mixed, true, selection), false);
    }
  }
});

test("only unfinished read-only supervisor tasks can carry an inactive reason", () => {
  const inactive = row => validSiteTaskSnapshot({ ...supervisor([row]), tasks_filter: "inactive" },
    true, { ...paths, filter: "inactive" });
  const frozen = { ...reviewed, can_act: false };
  for (const inactive_reason of ["ended", "cancelled", "changed", "site_inactive"]) {
    const row = { ...frozen, inactive_reason };
    assert.equal(inactive(row), true);
    assert.equal(inactive({ ...row, status: "pending", events: [created, event] }), true);
    assert.equal(inactive({ ...row, can_act: true }), false);
    assert.equal(inactive({ ...row, overdue: true }), false);
    assert.equal(inactive({ ...done, inactive_reason }), false);
    assert.equal(valid(supervisor([row]), true), false);
    assert.equal(valid(agent([{ ...offShift, inactive_reason }])), false);
  }
  assert.equal(inactive(frozen), false);
  for (const inactive_reason of [null, [], ["changed"], "future", "toString", "__proto__", ""])
    assert.equal(inactive({ ...frozen, inactive_reason }), false);
});

test("later supervisor pages cannot reuse a task cursor from another filter or replay the boundary", () => {
  const data = { ...supervisor(), tasks_filter: "open", tasks_page: 2, tasks_total: 101,
    assignments_page: 2, assignments_total: 201 };
  const selection = { filter: "open", tasks: ["open:2." + id(8)], assignments: ["2." + id(9)] };
  assert.equal(validSiteTaskSnapshot(data, true, selection), true);
  assert.equal(validSiteTaskSnapshot({ ...data, tasks_total: 201, assignments_total: 101 }, true, selection), false);
  for (const cursor of ["2." + id(8), "completed:2." + id(8), "open:2." + task.id]) {
    assert.equal(validSiteTaskSnapshot(data, true, { ...selection, tasks: [cursor] }), false);
  }
});

test("database dates and nested JSON timestamps agree before serialization", () => {
  const dates = row => ({ ...row, starts_at: new Date(row.starts_at), ends_at: new Date(row.ends_at) });
  const parsed = { ...dates(reviewed), due_at: new Date(reviewed.due_at) };
  const payload = supervisor([parsed], [dates(assignment)]);
  assert.ok(validSiteTaskRows(payload, true));
  assert.ok(validSiteTaskRows(JSON.parse(JSON.stringify(payload)), true));
  assert.equal(validSiteTaskRows(supervisor([{ ...parsed, due_at: new Date(NaN) }]), true), false);
  assert.equal(validSiteTaskRows(agent([{ ...offShift, tenant_id: "private" }]), false), false);
  assert.equal(validSiteTaskRows(agent([onShift, { ...offShift, id: id(6) }]), false), false);
});

test("each role gets only its own page and row fields, bound to the requested paths", () => {
  assert.equal(valid(agent([])), true);
  assert.equal(valid(supervisor([], []), true), true);
  assert.equal(valid(agent()), true);
  assert.equal(valid(supervisor(), true), true);
  assert.equal(valid(supervisor()), false);
  assert.equal(valid(agent(), true), false);
  for (const [page, role] of [[agent(), false], [supervisor(), true]]) {
    assert.equal(valid({ ...page, tenant_id: "private" }, role), false);
    assert.equal(valid({ ...page, tasks: [...page.tasks, ...page.tasks], tasks_total: 2 }, role), false);
    assert.equal(valid({ ...page, tasks_truncated: true }, role), false);
    const later = { ...page, tasks_page: 2, tasks_total: 101 };
    assert.equal(valid(later, role), false);
    assert.equal(validSiteTaskSnapshot(later, role, { ...paths, tasks: ["2." + id(8)] }), true);
    assert.equal(validSiteTaskSnapshot(later, role, { ...paths, tasks: ["2." + task.id] }), false);
    for (const key of Object.keys(page.tasks[0])) {
      const partial = { ...page.tasks[0] };
      delete partial[key];
      assert.equal(valid({ ...page, tasks: [partial] }, role), false, key);
    }
  }
  assert.equal(valid(agent([reviewed])), false);
  assert.equal(valid(supervisor([onShift]), true), false);
  assert.equal(valid(supervisor([{ ...reviewed, shift_id: null }]), true), false);
  assert.equal(valid(supervisor([{ ...reviewed, shift_started_at: null }]), true), false);
  assert.equal(valid({ ...supervisor(), assignments_page: 2, assignments_total: 201 }, true), false);
});

test("agent actions require the same open shift, while overdue tasks remain visible off shift", () => {
  const pending = { ...onShift, id: id(4), status: "pending" };
  const finished = { ...offShift, id: id(5), status: "completed", proof: "Fermé." };
  assert.equal(valid(agent([onShift, pending, finished])), true);
  assert.equal(valid(agent([{ ...offShift, overdue: true }, finished])), true);
  for (const change of [
    { shift_id: null }, { shift_started_at: null }, { shift_id: "bad" }, { shift_started_at: "invalid" },
    { can_act: false }, { status: "completed" }, { agent_sub: "other" }, { events: [] },
    { version: 0 }, { version: "2" }, { status: "closed" }, { proof: "unexpected" }, { overdue: 0 },
    { assignment_id: "bad" }, { starts_at: task.ends_at }, { due_at: "2026-06-01T20:00:00.001Z" }
  ]) assert.equal(valid(agent([{ ...onShift, ...change }])), false);
  assert.equal(valid(agent([{ ...offShift, can_act: true }])), false);
  assert.equal(valid(agent([{ ...finished, overdue: true }])), false);
  assert.equal(valid(agent([{ ...finished, shift_id: id(3), shift_started_at: task.starts_at }])), false);
  assert.equal(valid(agent([offShift, pending])), false);
  assert.equal(valid(agent([onShift, { ...offShift, id: id(4) }])), false);
  assert.equal(valid(agent([onShift, { ...pending, shift_id: id(6) }])), false);
  assert.equal(valid(agent([onShift, { ...pending, shift_started_at: "2026-06-01T12:01:00.000Z" }])), false);
});

test("agent work filters are role-specific and required even on empty pages", () => {
  for (const filter of ["pending", "acknowledged", "late", "done"]) {
    const empty = { ...agent([]), tasks_filter: filter };
    const selection = { ...paths, filter };
    assert.equal(validSiteTaskRows(empty, false, filter), true);
    assert.equal(validSiteTaskSnapshot(empty, false, selection), true);
    assert.equal(validSiteTaskRows(empty, false), false);
    assert.equal(validSiteTaskRows(agent([]), false, filter), false);
    assert.equal(validSiteTaskSnapshot({ ...empty, tasks_filter: filter === "done" ? "late" : "done" },
      false, selection), false);
    assert.equal(validSiteTaskRows({ ...supervisor([]), tasks_filter: filter }, true, filter), false);
    assert.equal(validSiteTaskRows({ ...supervisor([]), tasks_filter: filter }, false, filter), false);
  }
  for (const filter of ["open", "overdue", "completed", "inactive", "", null, ["late"], "other"]) {
    assert.equal(validSiteTaskRows({ ...agent([]), tasks_filter: filter }, false, filter), false);
  }
});

test("agent work uses task state and lateness independently of an open shift", () => {
  const pending = { ...offShift, id: id(4), status: "pending" };
  const latePending = { ...pending, id: id(5), overdue: true };
  const lateAcknowledged = { ...offShift, id: id(6), overdue: true };
  const finished = { ...offShift, id: id(7), status: "completed", proof: "Fermé." };
  const tasks = [pending, offShift, latePending, lateAcknowledged, finished];
  assert.equal(valid(agent(tasks)), true);
  for (const [filter, matching] of [
    ["pending", [pending, latePending]],
    ["acknowledged", [offShift, lateAcknowledged]],
    ["late", [latePending, lateAcknowledged]],
    ["done", [finished]]
  ]) {
    const selection = { ...paths, filter };
    const data = { ...agent(matching), tasks_filter: filter };
    assert.equal(validSiteTaskRows(data, false, filter), true);
    assert.equal(validSiteTaskSnapshot(data, false, selection), true);
    for (const extra of tasks.filter(row => !matching.includes(row))) {
      const mixed = { ...data, tasks: [...matching, extra], tasks_total: matching.length + 1 };
      assert.equal(validSiteTaskRows(mixed, false, filter), false);
      assert.equal(validSiteTaskSnapshot(mixed, false, selection), false);
    }
  }
  const later = { ...agent([{ ...onShift, overdue: true }]), tasks_filter: "late", tasks_page: 2, tasks_total: 101 };
  const check = cursor => validSiteTaskSnapshot(later, false, { ...paths, filter: "late", tasks: [cursor] });
  assert.equal(check("late:2." + id(8)), true);
  for (const cursor of ["2." + id(8), "acknowledged:2." + id(8), "overdue:2." + id(8), "late:2." + task.id]) {
    assert.equal(check(cursor), false);
  }
});

test("only actionable tasks must still match their visible assignment and its current agent", () => {
  const changed = { ...assignment, agent_sub: "replacement" };
  assert.equal(valid(supervisor([reviewed], [{ ...assignment, id: id(8) }]), true), true);
  assert.equal(valid(supervisor([{ ...reviewed, can_act: false }], [changed]), true), true);
  assert.equal(valid(supervisor([{ ...reviewed, can_act: false, overdue: true }]), true), false);
  for (const change of [
    { title: "Quart modifié" }, { agent_sub: "replacement" }, { site_label: "Portail secondaire" },
    { starts_at: "2026-06-01T11:59:00.000Z" }, { ends_at: "2026-06-01T20:01:00.000Z" },
    { site_id: id(7) }, { assignment_version: undefined }
  ]) assert.equal(valid(supervisor([reviewed], [{ ...assignment, ...change }]), true), false);
  for (const assignment_version of ["0", "9223372036854775807"]) {
    assert.equal(valid(supervisor([], [{ ...assignment, assignment_version }]), true), true);
  }
  for (const assignment_version of [0, "", "00", "-1", "+1", "1e3", "9223372036854775808"]) {
    assert.equal(valid(supervisor([], [{ ...assignment, assignment_version }]), true), false);
  }
});

test("the supervisor journal ends at the displayed revision, state, agent and exact deadline", () => {
  const check = row => valid(supervisor([row]), true);
  assert.equal(check({ ...reviewed, starts_at: new Date(task.starts_at), ends_at: new Date(task.ends_at),
    due_at: new Date(task.due_at) }), true);
  assert.equal(check({ ...reviewed, version: 1, status: "pending", instructions: created.instructions,
    events: [created] }), true);
  assert.equal(check({ ...reviewed, status: "pending", events: [created, event] }), true);
  assert.equal(check(done), true);
  for (const change of [
    { events: [] }, { events_truncated: true }, { version: 3 }, { status: "pending" },
    { title: "Autre titre" }, { instructions: "Autre consigne." }, { due_at: "2026-06-01T12:00:00.000Z" },
    { events: [created, acknowledged] }, { events: [created, event, event, acknowledged] },
    { events: [created, { ...event, instructions: "Consigne différente." }, acknowledged] },
    { events: [created, { ...event, due_at: "2026-06-01T12:00:00-05:00" }, acknowledged] },
    { events: [created, event, { ...acknowledged, actor_sub: "other" }] },
    { events: [{ ...created, shift_id: id(3) }, event, acknowledged] }
  ]) assert.equal(check({ ...reviewed, ...change }), false);
  for (const change of [
    { proof: "Autre preuve." }, { can_act: true }, { events: [created, event, completed] },
    { events: [...reviewed.events, { ...completed, actor_sub: "other" }] },
    { events: [created, event, { ...acknowledged, actor_sub: "other" }, completed] }
  ]) assert.equal(check({ ...done, ...change }), false);
});

test("a truncated journal preserves the latest twenty consecutive revisions", () => {
  const events = Array.from({ length: 20 }, (_, i) => ({ ...event, version: i + 2 }));
  const row = { ...reviewed, status: "pending", version: 21, events, events_truncated: true };
  assert.equal(valid(supervisor([row]), true), true);
  for (const change of [
    { events_truncated: false }, { events: events.slice(1) }, { events: [created, ...events] },
    { events: events.map(e => e.version === 7 ? { ...e, version: 8 } : e) }
  ]) assert.equal(valid(supervisor([{ ...row, ...change }]), true), false);
});
