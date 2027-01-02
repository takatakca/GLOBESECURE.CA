import test from "node:test";
import assert from "node:assert/strict";
import { onTaskSuspend, taskEditorKey, canKeepTaskEditor, interruptTaskPanel } from "../lib/site-task-suspension.mjs";

const id = n => "ac29e63d-f7b4-4627-83c2-" + String(n).padStart(12, "0");
const assignment = {
  id: id(1), title: "Quart de jour", agent_sub: "agent", site_label: "Entrée principale",
  starts_at: "2027-06-01T12:00:00.000Z", ends_at: "2027-06-01T20:00:00.000Z",
  assignment_version: "9007199254740993"
};
const task = {
  id: id(2), assignment_id: assignment.id, assignment_title: assignment.title,
  site_label: assignment.site_label, starts_at: assignment.starts_at, ends_at: assignment.ends_at,
  title: "Portail", instructions: "Fermer le portail.", due_at: "2027-06-01T16:00:00.000Z",
  version: 2, status: "acknowledged", proof: "", overdue: false, can_act: true
};
const agentTask = { ...task, shift_id: id(3), shift_started_at: task.starts_at };
const supervisorTask = { ...task, agent_sub: assignment.agent_sub };

test("the task panel loses ownership before abort listeners can publish anything", () => {
  for (const writing of [false, true]) {
    const controller = new AbortController();
    const panel = {
      locked: { current: false }, contents: { current: { hidden: false } },
      request: { current: controller }, writing: { current: writing }
    };
    const observations = [];
    controller.signal.addEventListener("abort", () => {
      observations.push([panel.locked.current, panel.contents.current.hidden,
        panel.request.current, panel.writing.current]);
    });
    assert.equal(interruptTaskPanel(panel), writing);
    assert.deepEqual(observations, [[true, true, null, false]]);
    panel.contents.current = null;
    assert.equal(interruptTaskPanel(panel), false);
    assert.equal(observations.length, 1);
  }
});

test("only concealment, page departure and a persisted return suspend task editors", () => {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  const show = persisted => win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
  const hide = hidden => { doc.hidden = hidden; doc.dispatchEvent(new Event("visibilitychange")); };
  let calls = 0;
  const listen = () => onTaskSuspend(() => { calls++; }, { doc, win });
  const detach = listen();
  show(false);
  hide(false);
  assert.equal(calls, 0);
  hide(true);
  assert.equal(calls, 1);
  hide(false);
  assert.equal(calls, 1);
  win.dispatchEvent(new Event("pagehide"));
  assert.equal(calls, 2);
  show(true);
  assert.equal(calls, 3);
  detach();
  hide(true);
  win.dispatchEvent(new Event("pagehide"));
  show(true);
  assert.equal(calls, 3);
  const detachHidden = listen();
  assert.equal(calls, 4);
  detachHidden();
});

test("creation stays bound to the exact supervisor assignment in both snapshots", () => {
  const selected = assignment.id + ":" + assignment.assignment_version;
  const previous = { tasks: [], assignments: [assignment] };
  const keep = (next, selection = selected, supervisor = true) =>
    canKeepTaskEditor(previous, next, "create", supervisor, selection);
  const fresh = { tasks: [], assignments: [{ ...assignment, id: id(4) }, { ...assignment }] };
  assert.equal(keep(fresh), true);
  const scoped = { ...previous, tasks_scope: selected };
  assert.equal(canKeepTaskEditor(scoped, { ...fresh, tasks_scope: selected }, "create", true, selected), true);
  assert.equal(canKeepTaskEditor(scoped, fresh, "create", true, selected), false);
  assert.equal(canKeepTaskEditor(previous, { ...fresh, tasks_scope: selected }, "create", true, selected), false);
  assert.equal(keep(fresh, selected, false), false);
  assert.equal(keep(fresh, ""), false);
  assert.equal(keep(fresh, id(4) + ":" + assignment.assignment_version), false);
  assert.equal(keep({ tasks: [], assignments: [] }), false);
  for (const patch of [
    { id: id(4) }, { assignment_version: "9007199254740992" }, { agent_sub: "other" },
    { site_label: "Entrée sud" }, { title: "Quart modifié" },
    { starts_at: "2027-06-01T12:01:00.000Z" }, { ends_at: "2027-06-01T20:01:00.000Z" }
  ]) assert.equal(keep({ tasks: [], assignments: [{ ...assignment, ...patch }] }), false);
});

test("agents edit proof only after acknowledgement and supervisors can revise either unfinished state", () => {
  assert.equal(taskEditorKey(agentTask), task.id + ":2:" + agentTask.shift_id);
  assert.equal(taskEditorKey(supervisorTask), task.id + ":2:");
  for (const [row, supervisor] of [[agentTask, false], [supervisorTask, true]]) {
    for (const status of ["pending", "acknowledged", "completed"]) {
      const current = { ...row, status, can_act: status !== "completed" };
      const snapshot = { tasks: [current] };
      const expected = status === "acknowledged" || (supervisor && status === "pending");
      assert.equal(canKeepTaskEditor(snapshot, snapshot, taskEditorKey(current), supervisor), expected);
    }
  }
});

for (const [row, supervisor] of [[agentTask, false], [supervisorTask, true]]) {
  test((supervisor ? "revision" : "proof") + " survives a change of lateness but no change of scope or instructions", () => {
    const key = taskEditorKey(row);
    const before = { tasks: [row] };
    const after = { tasks: [{ ...row, id: id(8) }, { ...row, overdue: true }] };
    assert.equal(canKeepTaskEditor(before, after, key, supervisor), true);
    assert.equal(canKeepTaskEditor(before, after, taskEditorKey(after.tasks[0]), supervisor), false);
    assert.equal(canKeepTaskEditor(before, { tasks: [] }, key, supervisor), false);
    const roleChanges = supervisor ? [{ agent_sub: "other" }] : [
      { shift_id: id(9) }, { shift_started_at: "2027-06-01T12:00:00.001Z" }
    ];
    for (const patch of [
      { id: id(9) }, { version: 3 }, { can_act: false }, { status: "pending" },
      { assignment_id: id(5) }, { assignment_title: "Quart modifié" }, { site_label: "Entrée sud" },
      { starts_at: "2027-06-01T12:01:00.000Z" }, { ends_at: "2027-06-01T20:01:00.000Z" },
      { title: "Clôture" }, { instructions: "Vérifier le portail." }, { due_at: "2027-06-01T16:01:00.000Z" },
      ...roleChanges
    ]) {
      const changed = { tasks: [{ ...row, ...patch }] };
      assert.equal(canKeepTaskEditor(before, changed, key, supervisor), false);
      assert.equal(canKeepTaskEditor(changed, before, key, supervisor), false);
    }
  });
}
