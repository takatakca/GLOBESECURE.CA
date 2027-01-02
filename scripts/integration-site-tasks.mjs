// Called only by integration-assignments.mjs with its guarded disposable database
// and loopback HTTP client. No database connection or session is created on import.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { matchesTaskReceipt } from "../lib/site-task-transport.mjs";
import { taskRevision, validTaskHistory } from "../lib/site-task-history.mjs";
import { validSiteTaskSnapshot } from "../lib/site-task-snapshot.mjs";
import { verifySiteTaskJournal } from "./integration-site-task-journal.mjs";

const supervision = "/api/supervision/tasks";
const portal = "/api/agent/tasks";
const schedules = "/api/supervision/assignments";
const sites = "/api/supervision/sites";
const shifts = "/api/agent/shifts";

export async function verifySiteTasks({ pool, session, invoke, invokeRaw }) {
  await verifySiteTaskJournal(pool);
  const tenant = "task-fixture";
  const agentSub = "task-agent";
  const supervisorSub = "task-supervisor";
  const supervisor = await session(supervisorSub, tenant, "globesecure_supervisor");
  const agent = await session(agentSub, tenant, "globesecure_agent");
  const colleague = await session("task-colleague", tenant, "globesecure_agent");
  const customer = await session("task-client", tenant, "globesecure_client");
  // Matching subjects in another organization must still be isolated.
  const outside = await session(agentSub, "task-other", "globesecure_agent");
  const outsideSupervisor = await session(supervisorSub, "task-other", "globesecure_supervisor");

  async function call(path, cookie, status = 200, body, method = body ? "POST" : "GET") {
    const response = await invoke(path, cookie, method, body);
    assert.equal(response.status, status, `${method} ${path} ${body?.action ?? ""} expected ${status}, got ${response.status}`);
    if (status >= 400) assert.ok(response.payload.error);
    if (method === "POST" && status < 300 && [portal, supervision].includes(path)) {
      assert.equal(matchesTaskReceipt(body, status, response.payload), true, body.action);
    }
    return response.payload;
  }

  // Each command is otherwise valid at this exact point in the workflow.
  // A last-value-wins parser would execute it and break the next transition.
  async function rejectAmbiguous(path, cookie, command, escapedName) {
    const json = JSON.stringify(command);
    const repeated = '{"' + escapedName + '":null,' + json.slice(1);
    const duplicate = await invokeRaw(path, cookie, "POST", repeated);
    assert.equal(duplicate.status, 400, command.action);
    assert.deepEqual(Object.keys(duplicate.payload), ["error"]);
    const ambiguous = await invokeRaw(path, cookie, "POST", json,
      { "Content-Type": "application/json; charset=utf-8; charset=utf-8" });
    assert.equal(ambiguous.status, 415, command.action);
    assert.deepEqual(Object.keys(ambiguous.payload), ["error"]);
  }

  for (const person of [agent, colleague, outside]) {
    await call("/api/agent/roster", person, 200, undefined, "POST");
  }
  const { site } = await call(sites, supervisor, 201, { name: "Site de test" });
  const now = Date.now();
  const at = minutes => new Date(now + minutes * 60_000).toISOString();
  const schedule = { agentSub, siteId: site.id, title: "Quart de test", startsAt: at(-2), endsAt: at(60) };
  const { assignment } = await call(schedules, supervisor, 201, schedule);
  const future = { ...schedule, startsAt: at(90), endsAt: at(150) };
  const later = (await call(schedules, supervisor, 201, future)).assignment;
  const create = {
    action: "create", assignmentId: assignment.id, assignmentVersion: "0",
    title: "Entrée nord", instructions: "Vérifier la porte nord.", dueAt: at(30),
  };
  // Reach the PostgreSQL character limits with supplementary characters.
  // The final letters must survive the write, receipt and journal unchanged.
  const advance = { ...create, assignmentId: later.id, dueAt: future.startsAt,
    title: "🔑".repeat(139) + "A", instructions: "🔒".repeat(1999) + "B" };

  await call(supervision, agent, 403);
  await call(supervision, agent, 403, create);
  await call(portal, customer, 403);
  await call(supervision, outsideSupervisor, 404, create);
  await call(supervision, supervisor, 404, { ...create, assignmentId: randomUUID() });
  for (const invalid of [
    { title: "ab" }, { instructions: "x".repeat(2001) }, { dueAt: "not-a-date" },
    { assignmentVersion: 0 }, { tenantId: tenant },
  ]) await call(supervision, supervisor, 400, { ...create, ...invalid });
  await call(supervision, supervisor, 409, { ...create, dueAt: at(-1) });
  await call(supervision, supervisor, 409, { ...create, dueAt: at(61) });
  await call(supervision, supervisor, 409, { ...advance, dueAt: at(80) });

  await rejectAmbiguous(supervision, supervisor, create, "assignment\\u0049d");
  assert.equal((await call(supervision, supervisor)).tasks_total, 0);
  const { task } = await call(supervision, supervisor, 201, create);
  await call(supervision, supervisor, 400, { ...advance, title: advance.title + "C" });
  await call(supervision, supervisor, 400, { ...advance, instructions: advance.instructions + "D" });
  const planned = (await call(supervision, supervisor, 201, advance)).task;
  assert.equal(task.version, 1);
  assert.equal(task.status, "pending");
  const mine = await call(portal, agent);
  const firstPages = { tasks: [], assignments: [] };
  async function agentWork(person, filter, expected) {
    const cursors = [];
    for (let offset = 0; offset < Math.max(1, expected.length); offset += 100) {
      const query = new URLSearchParams({ work: filter });
      if (cursors.length) query.set("tasks", cursors.at(-1));
      const page = await call(portal + "?" + query, person);
      assert.ok(validSiteTaskSnapshot(page, false, { tasks: cursors, filter }));
      assert.equal(page.tasks_total, expected.length);
      assert.equal(Object.hasOwn(page, "assignments_total"), false);
      assert.deepEqual(page.tasks.map(t => t.id), expected.slice(offset, offset + 100));
      assert.equal(page.tasks_truncated, offset + 100 < expected.length);
      if (page.tasks_next) cursors.push(page.tasks_next);
    }
    return cursors;
  }
  await agentWork(agent, "pending", [task.id]);
  await agentWork(colleague, "pending", []);
  await agentWork(outside, "pending", []);
  await agentWork(agent, "acknowledged", []);
  await agentWork(agent, "done", []);
  await call(portal + "?work=pending", customer, 403);
  await call(supervision + "?work=pending", supervisor, 400);
  assert.ok(validSiteTaskSnapshot(mine, false, firstPages));
  assert.equal(validSiteTaskSnapshot(mine, true, firstPages), false);
  assert.deepEqual(mine.tasks.map(row => row.id), [task.id], "future work is not visible yet");
  assert.equal("assignments" in mine, false);
  assert.equal(mine.tasks_total, 1);
  const [pending] = mine.tasks;
  assert.equal(pending.assignment_id, assignment.id);
  assert.equal(pending.site_label, site.name);
  assert.equal(pending.can_act, false);
  assert.equal(pending.shift_id, null);
  assert.equal(pending.overdue, false);
  assert.equal("events" in pending, false);
  assert.equal("agent_sub" in pending, false);
  assert.deepEqual((await call(portal, colleague)).tasks, []);
  assert.deepEqual((await call(portal, outside)).tasks, []);
  const isolated = await call(supervision, outsideSupervisor);
  assert.deepEqual(isolated.tasks, []);
  assert.deepEqual(isolated.assignments, []);
  assert.equal(isolated.tasks_total, 0);
  assert.equal(isolated.assignments_total, 0);

  const instruction = { action: "acknowledge", taskId: task.id, version: 1 };
  const revise = {
    action: "revise", taskId: task.id, version: 1, expectedStatus: task.status, title: "Entrée sud",
    instructions: "Vérifier la porte sud.", dueAt: schedule.endsAt,
  };
  await call(portal, customer, 403, { ...instruction, shiftId: randomUUID() });
  await call(portal, agent, 409, { ...instruction, shiftId: randomUUID() });
  await call(supervision, outsideSupervisor, 404, revise);
  const start = {
    action: "start", consent: true, consentVersion: "2026-10-14",
    position: { latitude: 0, longitude: 0, accuracy: 10 },
  };
  const clockIn = async person => (await call(shifts, person, 200, start)).shift.id;
  const firstShift = await clockIn(agent);
  const colleagueShift = await clockIn(colleague);
  const outsideShift = await clockIn(outside);
  async function taskOnShift(expected) {
    const row = (await call(portal, agent)).tasks.find(item => item.id === task.id);
    assert.equal(row.can_act, expected !== null);
    assert.equal(row.shift_id, expected);
    if (expected === null) assert.equal(row.shift_started_at, null);
    else assert.ok(Number.isFinite(Date.parse(row.shift_started_at)));
    return row;
  }
  async function rejectInvalidShift(body) {
    for (const shiftId of [undefined, null, "bad", [body.shiftId]]) {
      await call(portal, agent, 400, { ...body, shiftId });
    }
    for (const shiftId of [colleagueShift, outsideShift, randomUUID()]) {
      await call(portal, agent, 409, { ...body, shiftId });
    }
  }
  const ack = { ...instruction, shiftId: (await taskOnShift(firstShift)).shift_id };
  const complete = { ...ack, action: "complete", proof: "🔒".repeat(499) + "E" };
  await call(portal, colleague, 404, { ...ack, shiftId: colleagueShift });
  await call(portal, outside, 404, { ...ack, shiftId: outsideShift });
  await call(portal, agent, 404, { ...ack, taskId: randomUUID() });
  await call(portal, agent, 409, { ...ack, taskId: planned.id });
  await rejectInvalidShift(ack);
  await call(portal, agent, 400, { ...ack, proof: "unexpected" });
  await call(portal, agent, 409, complete);
  await rejectAmbiguous(portal, agent, ack, "sh\\u0069ftId");
  assert.equal((await call(portal, agent, 200, ack)).task.status, "acknowledged");
  await agentWork(agent, "pending", []);
  await agentWork(agent, "acknowledged", [task.id]);
  await call(portal, agent, 409, ack);

  // Reading does not advance the version. The pending form is stale even
  // though it still names the right task, assignment and version.
  await call(supervision, supervisor, 400, { ...revise, expectedStatus: undefined });
  await call(supervision, supervisor, 400, { ...revise, expectedStatus: "completed" });
  await call(supervision, supervisor, 409, revise);
  const seen = (await call(supervision, supervisor)).tasks.find(row => row.id === task.id);
  assert.equal(seen.version, revise.version);
  assert.equal(seen.status, "acknowledged");
  assert.deepEqual(seen.events.map(row => row.action), ["create", "acknowledge"]);
  const confirmedRevision = { ...revise, expectedStatus: seen.status };
  await rejectAmbiguous(supervision, supervisor, confirmedRevision, "expected\\u0053tatus");
  const revised = (await call(supervision, supervisor, 200, confirmedRevision)).task;
  assert.equal(revised.status, "pending");
  assert.equal(revised.version, 2);
  await agentWork(agent, "pending", [task.id]);
  await agentWork(agent, "acknowledged", []);
  await call(supervision, supervisor, 409, revise);
  await call(portal, agent, 409, ack);
  await call(portal, agent, 409, { ...complete, version: 2 });
  // A pending action from the first shift cannot follow the agent into the next one.
  const secondAck = { ...ack, version: 2 };
  await call(shifts, agent, 200, { action: "stop" });
  await taskOnShift(null);
  await call(portal, agent, 409, secondAck);
  const secondShift = await clockIn(agent);
  await call(portal, agent, 409, secondAck);
  const refreshed = await taskOnShift(secondShift);
  assert.equal(refreshed.status, "pending");
  const acknowledged = (await call(portal, agent, 200, { ...secondAck, shiftId: refreshed.shift_id })).task;
  assert.equal(acknowledged.version, 2);
  assert.equal(acknowledged.status, "acknowledged");
  for (const field of ["title", "instructions", "due_at", "shift_id"]) {
    assert.equal(acknowledged[field], refreshed[field], "acknowledgement must match the displayed " + field);
  }
  const completion = { ...complete, version: 2, shiftId: (await taskOnShift(secondShift)).shift_id };
  await call(portal, agent, 409, { ...completion, version: 1 });
  await call(portal, agent, 400, { ...completion, proof: "x".repeat(501) });
  await rejectInvalidShift(completion);
  await rejectAmbiguous(portal, agent, completion, "pro\\u006ff");
  // The same subject still has an open shift elsewhere, and a colleague is on duty here.
  await call(shifts, agent, 200, { action: "stop" });
  await taskOnShift(null);
  await call(portal, agent, 409, completion);
  const resumed = await clockIn(agent);
  await call(portal, agent, 409, completion);
  const ready = await taskOnShift(resumed);
  assert.equal(ready.status, "acknowledged");
  const finish = () => invoke(portal, agent, "POST", { ...completion, shiftId: ready.shift_id });
  const race = await Promise.all([finish(), finish()]);
  assert.deepEqual(race.map(result => result.status).sort(), [200, 409]);
  assert.equal(race.find(result => result.status === 200).payload.task.status, "completed");
  assert.ok(matchesTaskReceipt({ ...completion, shiftId: ready.shift_id }, 200,
    race.find(result => result.status === 200).payload));
  const completedRow = race.find(result => result.status === 200).payload.task;
  for (const field of ["title", "instructions", "due_at", "shift_id"]) {
    assert.equal(completedRow[field], ready[field], "completion must match the displayed " + field);
  }
  assert.equal((await taskOnShift(null)).status, "completed");
  await agentWork(agent, "acknowledged", []);
  await agentWork(agent, "done", [task.id]);
  await call(supervision, supervisor, 409, { ...revise, version: 2 });

  const overview = await call(supervision, supervisor);
  assert.ok(validSiteTaskSnapshot(overview, true, firstPages));
  assert.deepEqual(overview.tasks.map(row => row.id), [planned.id, task.id]);
  for (const field of ["title", "instructions"]) {
    assert.equal(overview.tasks[0][field], advance[field]);
    assert.equal(overview.tasks[0].events[0][field], advance[field]);
  }
  assert.deepEqual(overview.assignments.map(row => row.id), [assignment.id, later.id]);
  assert.equal(validSiteTaskSnapshot({ ...overview, tasks: [...overview.tasks].reverse() }, true, firstPages), false);
  assert.equal(validSiteTaskSnapshot({ ...overview, assignments: [...overview.assignments].reverse() }, true, firstPages), false);
  assert.equal(validSiteTaskSnapshot(overview, false, firstPages), false);
  assert.ok(overview.tasks.every(row => !("shift_id" in row) && !("shift_started_at" in row)));
  const completed = overview.tasks.find(row => row.id === task.id);
  assert.equal(completed.agent_sub, agentSub);
  assert.equal(completed.status, "completed");
  assert.equal(completed.proof, complete.proof);
  assert.deepEqual(completed.events.map(e => [e.action, e.version, e.actor_sub]), [
    ["create", 1, supervisorSub], ["acknowledge", 1, agentSub], ["revise", 2, supervisorSub],
    ["acknowledge", 2, agentSub], ["complete", 2, agentSub],
  ]);
  for (const event of completed.events) {
    assert.equal("shift_id" in event, false);
    const source = event.version === 1 ? create : revise;
    assert.equal(event.title, source.title);
    assert.equal(event.instructions, source.instructions);
    assert.equal(new Date(event.due_at).toISOString(), source.dueAt);
    assert.ok(Number.isFinite(Date.parse(event.created_at)));
  }
  assert.equal(completed.events.at(-1).proof, complete.proof);
  async function filteredIds(person, filter) {
    const result = await call(supervision + "?filter=" + filter, person);
    assert.ok(validSiteTaskSnapshot(result, true, { ...firstPages, filter }));
    return result.tasks.map(row => row.id);
  }
  async function expectInactive(expected, person = supervisor) {
    const regular = await call(supervision, person);
    assert.ok(regular.tasks.every(row => !("inactive_reason" in row)));
    const cursors = [], reasons = new Map();
    for (let offset = 0; offset < Math.max(expected.length, 1); offset += 100) {
      const after = offset ? "&tasks=" + encodeURIComponent(cursors.at(-1)) : "";
      const page = await call(supervision + "?filter=inactive" + after, person);
      assert.ok(validSiteTaskSnapshot(page, true, { ...firstPages, tasks: cursors, filter: "inactive" }));
      assert.equal(page.tasks_total, expected.length);
      for (const key of ["assignments", "assignments_page", "assignments_next", "assignments_truncated", "assignments_total"]) {
        assert.deepEqual(page[key], regular[key]);
      }
      assert.equal(page.tasks.length, Math.min(100, expected.length - offset));
      assert.equal(page.tasks_truncated, offset + 100 < expected.length);
      for (const row of page.tasks) {
        assert.ok(!row.can_act && !row.overdue && row.status !== "completed");
        reasons.set(row.id, row.inactive_reason);
      }
      if (page.tasks_next) cursors.push(page.tasks_next);
    }
    assert.deepEqual(reasons, new Map(expected));
  }
  assert.deepEqual(await filteredIds(supervisor, "completed"), [task.id]);
  assert.deepEqual(await filteredIds(supervisor, "open"), [planned.id]);
  await expectInactive([]);
  await call(portal + "?filter=inactive", agent, 400);
  await call(supervision + "?filter=inactive", agent, 403);
  assert.deepEqual(await filteredIds(outsideSupervisor, "completed"), []);
  const previous = await call(supervision + "?history=" + task.id + "&version=2&status=completed&before=2.complete", supervisor);
  assert.ok(validTaskHistory(previous, { taskId: task.id, version: 2, status: "completed", before: "2.complete" },
    { agent: completed.agent_sub, anchor: completed.events.at(-1) }));
  assert.deepEqual(previous.events.map(e => e.action), ["create", "acknowledge", "revise", "acknowledge"]);
  const where = " WHERE tenant_id=$1 AND task_id=$2";
  const keys = [tenant, task.id];
  for (const statement of [
    "UPDATE gs_site_task_events SET title='Edited'",
    "DELETE FROM gs_site_task_events",
  ]) await assert.rejects(pool.query(statement + where, keys), { code: "55000" });
  const saved = await pool.query(`
    SELECT e.shift_id, (SELECT count(*)=1 FROM gs_audit a
      WHERE a.tenant_id=e.tenant_id AND a.actor_sub=e.actor_sub AND a.action='task.'||e.action
        AND a.shift_id IS NOT DISTINCT FROM e.shift_id AND a.at=e.created_at) AS audited
    FROM gs_site_task_events e WHERE e.tenant_id=$1 AND e.task_id=$2 ORDER BY e.id`, keys);
  assert.equal(saved.rowCount, 5, "exactly one event per accepted change");
  assert.ok(saved.rows.every(row => row.audited), "each decision shares its exact PostgreSQL instant with one audit");
  assert.deepEqual(saved.rows.map(row => row.shift_id), [null, firstShift, null, secondShift, resumed]);
  const audit = await pool.query(`
    SELECT action,shift_id FROM gs_audit WHERE tenant_id=$1 AND actor_sub=$2
      AND action IN ('task.acknowledge','task.complete') ORDER BY id`, [tenant, agentSub]);
  assert.deepEqual(audit.rows, [
    { action: "task.acknowledge", shift_id: firstShift },
    { action: "task.acknowledge", shift_id: secondShift },
    { action: "task.complete", shift_id: resumed },
  ]);

  // Bring the future shift into the present under a different agent. Neither the
  // old task nor a stale supervisor form may follow it into the new agent's inbox.
  const oldChoice = "?assignment=" + encodeURIComponent(later.id + ":0");
  assert.deepEqual((await call(supervision + oldChoice, supervisor)).tasks.map(row => row.id), [planned.id]);
  await call(supervision + oldChoice, outsideSupervisor, 409);
  await call(supervision + oldChoice, supervisor, 400, advance);
  await call(portal + oldChoice, agent, 400);
  await call(schedules + "/reschedule", supervisor, 200, {
    ...future, assignmentId: later.id, agentSub: "task-colleague", startsAt: schedule.startsAt,
  });
  await call(supervision, supervisor, 409, advance);
  await call(supervision, supervisor, 409, { ...revise, taskId: planned.id, dueAt: advance.dueAt });
  assert.deepEqual((await call(portal, colleague)).tasks, []);
  await call(portal, colleague, 404, { ...ack, taskId: planned.id, shiftId: colleagueShift });
  await call(portal, agent, 409, { ...ack, taskId: planned.id, shiftId: resumed });
  const current = (await call(supervision, supervisor)).assignments.find(row => row.id === later.id);
  assert.match(current.assignment_version, /^[1-9]\d*$/);
  await call(supervision + oldChoice, supervisor, 409);
  const scope = later.id + ":" + current.assignment_version;
  const currentChoice = "?assignment=" + encodeURIComponent(scope);
  const empty = await call(supervision + currentChoice, supervisor);
  assert.ok(validSiteTaskSnapshot(empty, true, { ...firstPages, scope }));
  assert.deepEqual(empty.tasks, []);
  assert.equal(empty.tasks_total, 0);
  const replacement = (await call(supervision, supervisor, 201, {
    ...advance, assignmentVersion: current.assignment_version, title: "Nouvelle consigne",
  })).task;
  const newAck = { ...ack, taskId: replacement.id, shiftId: colleagueShift };
  const currentTasks = await call(supervision + currentChoice, supervisor);
  assert.ok(validSiteTaskSnapshot(currentTasks, true, { ...firstPages, scope }));
  assert.deepEqual(currentTasks.tasks.map(row => row.id), [replacement.id]);
  assert.equal(currentTasks.tasks_total, 1);
  await call(supervision + currentChoice + "&filter=inactive", supervisor, 400);
  const visible = async () => (await call(portal, colleague)).tasks.map(row => row.id);
  assert.deepEqual(await visible(), [replacement.id]);
  assert.deepEqual(await filteredIds(supervisor, "open"), [replacement.id]);
  await expectInactive([[planned.id, "changed"]]);
  await call(sites, supervisor, 200, { id: site.id, action: "setActive", active: false }, "PATCH");
  await call(supervision + currentChoice, supervisor, 409);
  assert.deepEqual(await visible(), []);
  assert.deepEqual(await filteredIds(supervisor, "open"), []);
  await expectInactive([[planned.id, "site_inactive"], [replacement.id, "site_inactive"]]);
  await expectInactive([], outsideSupervisor);
  await call(portal, colleague, 409, newAck);
  await call(sites, supervisor, 200, { id: site.id, action: "setActive", active: true }, "PATCH");
  assert.deepEqual(await visible(), [replacement.id]);
  await expectInactive([[planned.id, "changed"]]);
  await call(schedules, supervisor, 200, { id: later.id, action: "cancel" }, "PATCH");
  assert.deepEqual(await visible(), []);
  await expectInactive([[planned.id, "cancelled"], [replacement.id, "cancelled"]]);
  await call(portal, colleague, 409, newAck);
  for (const person of [agent, colleague, outside]) await call(shifts, person, 200, { action: "stop" });

  // Tie every sort timestamp in a separate organization so only the UUID
  // determines which rows fall on either side of each boundary.
  const pageTenant = "task-pages";
  const manager = await session(supervisorSub, pageTenant, "globesecure_supervisor");
  const { site: yard } = await call(sites, manager, 201, { name: "Site des listes" });
  await pool.query(`INSERT INTO gs_agent_roster (tenant_id,agent_sub)
    SELECT $1,'page-agent-' || n FROM generate_series(1,203) AS series(n)`, [pageTenant]);
  const { rows: assignments } = await pool.query(`WITH seeded AS (
    INSERT INTO gs_assignments (tenant_id,agent_sub,site_id,site_label,title,created_by_sub,starts_at,ends_at)
    SELECT tenant_id,agent_sub,$2,$3,'Service de jour',$4,$5,$6 FROM gs_agent_roster WHERE tenant_id=$1
    RETURNING id,agent_sub
  ) SELECT * FROM seeded ORDER BY id`, [pageTenant, yard.id, yard.name, supervisorSub, schedule.startsAt, schedule.endsAt]);
  const { rows: tasks } = await pool.query(`WITH seeded AS (
    INSERT INTO gs_site_tasks (tenant_id,assignment_id,assignment_version,assignment_title,agent_sub,
      site_id,site_label,starts_at,ends_at,title,instructions,due_at)
    SELECT a.tenant_id,a.id,0,a.title,a.agent_sub,a.site_id,a.site_label,a.starts_at,a.ends_at,
      'Inspection ' || n,'Vérifier la porte.',$3::timestamptz + interval '345 microseconds'
    FROM gs_assignments a CROSS JOIN generate_series(1,203) AS series(n)
    WHERE a.tenant_id=$1 AND a.id=$2 RETURNING id
  ) SELECT id FROM seeded ORDER BY id`, [pageTenant, assignments[0].id, create.dueAt]);
  await pool.query(`INSERT INTO gs_site_task_events (tenant_id,task_id,version,actor_sub,action,title,instructions,due_at)
    SELECT tenant_id,id,version,$2,'create',title,instructions,due_at FROM gs_site_tasks WHERE tenant_id=$1`,
    [pageTenant, supervisorSub]);
  const worker = await session(assignments[0].agent_sub, pageTenant, "globesecure_agent");
  const shiftId = await clockIn(worker);
  function checkPage(result, key, page) {
    const [rows, size] = key === "tasks" ? [tasks, 100] : [assignments, 200];
    const end = size * page;
    assert.deepEqual(result[key].map(row => row.id), rows.slice(end - size, end).map(row => row.id));
    assert.equal(result[key + "_page"], page);
    assert.equal(result[key + "_total"], rows.length);
    assert.equal(result[key + "_truncated"], end < rows.length);
    assert.equal(result[key + "_next"], end < rows.length ? (page + 1) + "." + rows[end - 1].id : null);
  }
  const first = await call(supervision, manager);
  assert.ok(validSiteTaskSnapshot(first, true, firstPages));
  checkPage(first, "tasks", 1);
  checkPage(first, "assignments", 1);
  const taskQuery = "?tasks=" + first.tasks_next;
  const assignmentQuery = "?assignments=" + first.assignments_next;
  const second = await call(supervision + taskQuery, manager);
  checkPage(second, "tasks", 2);
  checkPage(second, "assignments", 1);
  const options = await call(supervision + assignmentQuery, manager);
  checkPage(options, "tasks", 1);
  checkPage(options, "assignments", 2);
  const both = await call(supervision + assignmentQuery + "&tasks=" + second.tasks_next, manager);
  assert.ok(validSiteTaskSnapshot(both, true, {
    tasks: [first.tasks_next, second.tasks_next], assignments: [first.assignments_next],
  }));
  checkPage(both, "tasks", 3);
  checkPage(both, "assignments", 2);
  assert.deepEqual(await filteredIds(manager, "overdue"), []);
  const open = await call(supervision + assignmentQuery + "&filter=open", manager);
  assert.equal(open.tasks_next, "open:" + first.tasks_next);
  checkPage(open, "assignments", 2);
  const filteredQuery = "?filter=open&tasks=" + encodeURIComponent(open.tasks_next);
  const moreOpen = await call(supervision + filteredQuery, manager);
  assert.ok(validSiteTaskSnapshot(moreOpen, true, { tasks: [open.tasks_next], assignments: [], filter: "open" }));
  assert.deepEqual(moreOpen.tasks, second.tasks);
  const pageScope = assignments[0].id + ":0";
  const selectedQuery = "?filter=open&assignment=" + encodeURIComponent(pageScope);
  const selected = await call(supervision + selectedQuery, manager);
  assert.equal(selected.tasks_next, pageScope + ":" + open.tasks_next);
  const nextSelected = "&tasks=" + encodeURIComponent(selected.tasks_next);
  const selectedPage = await call(supervision + selectedQuery + nextSelected, manager);
  assert.ok(validSiteTaskSnapshot(selectedPage, true, {
    tasks: [selected.tasks_next], assignments: [], filter: "open", scope: pageScope
  }));
  assert.deepEqual(selectedPage.tasks.map(row => row.id), second.tasks.map(row => row.id));
  assert.equal(selectedPage.tasks_total, tasks.length);
  await call(supervision + selectedQuery + "&tasks=" + encodeURIComponent(open.tasks_next), manager, 400);
  await call(supervision + "?filter=open&assignment=" + encodeURIComponent(assignments[1].id + ":0") + nextSelected, manager, 400);
  for (const query of ["?filter=all", "?filter=open&filter=completed", "?filter=open&tasks=" + first.tasks_next,
    "?filter=completed&tasks=" + open.tasks_next, "?tasks=" + open.tasks_next]) {
    await call(supervision + query, manager, 400);
  }
  await call(portal + "?filter=open", worker, 400);
  const pendingPages = await agentWork(worker, "pending", tasks.map(row => row.id));
  assert.equal(pendingPages.length, 2);
  const pendingQuery = "?work=pending&tasks=" + encodeURIComponent(pendingPages[0]);
  for (const query of ["?work=inactive", "?work=pending&work=late", "?work=pending&filter=open",
    "?work=late&tasks=" + pendingPages[0], "?work=pending&tasks=" + open.tasks_next,
    "?work=pending&tasks=" + first.tasks_next, "?work=done&assignments=" + first.assignments_next]) {
    await call(portal + query, worker, 400);
  }
  await call(supervision + "?filter=open", manager, 400, create);
  let inbox = await call(portal, worker);
  assert.ok(validSiteTaskSnapshot(inbox, false, firstPages));
  for (let page = 1; page <= 3; page++) {
    checkPage(inbox, "tasks", page);
    assert.ok(!Object.keys(inbox).some(key => key.startsWith("assignments")));
    assert.ok(inbox.tasks.every(row => row.can_act && row.shift_id === shiftId));
    if (inbox.tasks_next) inbox = await call(portal + "?tasks=" + inbox.tasks_next, worker);
  }
  for (const query of ["?tasks=bad", "?unknown=1", taskQuery + "&tasks=" + first.tasks_next,
    assignmentQuery + "&assignments=" + first.assignments_next, "?assignments=1." + assignments[0].id]) {
    await call(supervision + query, manager, 400);
  }
  await call(portal + assignmentQuery, worker, 400);
  await call(portal + "?tasks=2." + task.id, worker, 409);
  await call(supervision + "?assignments=2." + assignment.id, manager, 409);
  await call(supervision + "?tasks=2." + tasks[98].id, manager, 409);
  await call(portal + "?tasks=4." + tasks.at(-1).id, worker, 409);

  const last = inbox.tasks.at(-1);
  const accept = { action: "acknowledge", taskId: last.id, version: last.version, shiftId: last.shift_id };
  await call(portal + taskQuery, worker, 400, accept);
  await call(portal + "?work=pending", worker, 400, accept);
  assert.equal((await call(portal, worker, 200, accept)).task.status, "acknowledged");
  const oldLast = both.tasks.at(-1);
  assert.equal(oldLast.id, last.id);
  await call(supervision, manager, 409, { ...revise, taskId: oldLast.id,
    version: oldLast.version, expectedStatus: oldLast.status, dueAt: oldLast.due_at });
  await agentWork(worker, "pending", tasks.slice(0, -1).map(row => row.id));
  await agentWork(worker, "acknowledged", [last.id]);
  // A JS Date round trip would silently discard the final three digits.
  const deadline = await pool.query(`
    SELECT t.due_at=$3::timestamptz + interval '345 microseconds' AS precise, e.due_at=t.due_at AS preserved
    FROM gs_site_tasks t JOIN gs_site_task_events e ON e.tenant_id=t.tenant_id AND e.task_id=t.id
    WHERE t.tenant_id=$1 AND t.id=$2 AND e.action='acknowledge'`, [pageTenant, last.id, create.dueAt]);
  assert.deepEqual(deadline.rows, [{ precise: true, preserved: true }]);
  async function checkRevisedDeadline(id, expected, microseconds) {
    const revision = await pool.query(`
      SELECT t.due_at=$3::timestamptz + $4::int * interval '1 microsecond' AS precise,
             e.due_at=t.due_at AS preserved
      FROM gs_site_tasks t JOIN gs_site_task_events e ON e.tenant_id=t.tenant_id AND e.task_id=t.id
      WHERE t.tenant_id=$1 AND t.id=$2 AND e.action='revise' AND e.version=t.version`,
      [pageTenant, id, expected, microseconds]);
    assert.deepEqual(revision.rows, [{ precise: true, preserved: true }]);
  }
  // A text-only revision at the page boundary must keep the original sort key.
  {
    const boundary = first.tasks.at(-1);
    const { task: updated } = await call(supervision, manager, 200, {
      ...revise, taskId: boundary.id, version: boundary.version, dueAt: boundary.due_at,
    });
    assert.equal(updated.due_at, create.dueAt);
    await checkRevisedDeadline(boundary.id, create.dueAt, 345);
    for (const [path, person] of [[portal, worker], [supervision, manager]]) {
      const refreshed = await call(path, person);
      checkPage(refreshed, "tasks", 1);
      assert.equal(refreshed.tasks.at(-1).instructions, revise.instructions);
      checkPage(await call(path + taskQuery, person), "tasks", 2);
    }
  }
  // Moving one earlier row invalidates only the affected list's cursor.
  await call(supervision, manager, 200, { ...revise, taskId: first.tasks[0].id, dueAt: at(40) });
  await checkRevisedDeadline(first.tasks[0].id, at(40), 0);
  await call(portal + taskQuery, worker, 409);
  await call(portal + pendingQuery, worker, 409);
  await call(supervision + taskQuery, manager, 409);
  await call(supervision + filteredQuery, manager, 409);
  await call(supervision + selectedQuery + nextSelected, manager, 409);
  checkPage(await call(supervision + assignmentQuery, manager), "assignments", 2);
  const choice = both.assignments[0];
  const add = { ...create, assignmentId: choice.id, assignmentVersion: choice.assignment_version };
  await call(supervision + assignmentQuery, manager, 400, add);
  const added = (await call(supervision, manager, 201, add)).task;
  const linked = await pool.query("SELECT assignment_id FROM gs_site_tasks WHERE tenant_id=$1 AND id=$2",
    [pageTenant, added.id]);
  assert.deepEqual(linked.rows, [{ assignment_id: choice.id }]);
  const lastScope = choice.id + ":" + choice.assignment_version;
  const lastChoice = "assignment=" + encodeURIComponent(lastScope);
  await call(supervision + "?" + lastChoice, manager, 409);
  const lastSelection = await call(supervision + assignmentQuery + "&" + lastChoice, manager);
  assert.ok(validSiteTaskSnapshot(lastSelection, true, {
    tasks: [], assignments: [first.assignments_next], scope: lastScope
  }));
  assert.deepEqual(lastSelection.tasks.map(row => row.id), [added.id]);
  assert.equal(lastSelection.tasks_total, 1);
  assert.equal(lastSelection.assignments_total, assignments.length);
  await call(schedules, manager, 200, { id: assignments[1].id, action: "cancel" }, "PATCH");
  await call(supervision + assignmentQuery, manager, 409);
  // A 41-event task crosses two boundaries. The clock intentionally ties
  // across revisions, so only the append order can identify the next slice.
  const taskId = first.tasks[1].id;
  await pool.query(`
    WITH target AS (
      UPDATE gs_site_tasks SET version=41,title='Version 41' WHERE tenant_id=$1 AND id=$2
      RETURNING tenant_id,id,instructions,due_at
    )
    INSERT INTO gs_site_task_events
      (tenant_id,task_id,version,actor_sub,action,title,instructions,due_at,created_at)
    SELECT t.tenant_id,t.id,n,$3,'revise','Version '||n,t.instructions,t.due_at,now()
      FROM target t CROSS JOIN generate_series(2,41) AS series(n) ORDER BY n`,
    [pageTenant, taskId, supervisorSub]);
  const withHistory = await call(supervision, manager);
  assert.ok(validSiteTaskSnapshot(withHistory, true, firstPages));
  const shown = withHistory.tasks.find(item => item.id === taskId);
  assert.ok(shown.events_truncated);
  assert.equal(shown.events.length, 20);
  const history = before => "?history=" + taskId + "&version=41&status=pending&before=" + before;
  const readEarlier = async firstEvent => {
    const before = firstEvent.version + "." + firstEvent.action;
    const page = await call(supervision + history(before), manager);
    assert.ok(validTaskHistory(page, { taskId, version: 41, status: "pending", before },
      { agent: shown.agent_sub, anchor: firstEvent }));
    return page;
  };
  const middle = await readEarlier(shown.events[0]);
  assert.ok(middle.has_more);
  const oldest = await readEarlier(middle.events[0]);
  assert.equal(oldest.has_more, false);
  for (const [earlier, later] of [[oldest, middle], [middle, shown]]) {
    const previous = earlier.events.at(-1);
    const revision = later.events[0];
    assert.deepEqual(taskRevision(previous, revision), {
      from: previous.version, to: revision.version,
      changes: [{ field: "title", before: previous.title, after: revision.title }]
    });
  }
  assert.deepEqual([...oldest.events, ...middle.events, ...shown.events].map(e => e.version),
    Array.from({ length: 41 }, (_, i) => i + 1));
  const older = history("22.revise");
  await call(supervision + older, supervisor, 404);
  await call(supervision + older, worker, 403);
  await call(portal + older, worker, 400);
  await call(supervision + older, manager, 400, accept);
  await call(supervision + older + "&tasks=1", manager, 400);
  await call(supervision + history("21.acknowledge"), manager, 409);
  await call(portal, worker, 200, { ...accept, taskId, version: 41 });
  await call(supervision + older, manager, 409, undefined, "GET");
  const confirmed = await call(supervision + older.replace("pending", "acknowledged"), manager);
  assert.equal(confirmed.events.length, 20);
  await pool.query("UPDATE gs_site_tasks SET starts_at=now()-interval '16 days',ends_at=now()-interval '15 days',due_at=now()-interval '15 days' WHERE tenant_id=$1 AND id=$2",
    [pageTenant, taskId]);
  await call(supervision + older.replace("pending", "acknowledged"), manager, 404);
  // Seed expired deadlines within the current shift, without waiting for
  // the clock or changing any immutable journal entry. The 101st row must
  // still be reachable despite the larger set of tasks due later.
  const { rows: late } = await pool.query(`WITH seeded AS (
    INSERT INTO gs_site_tasks (tenant_id,assignment_id,assignment_version,assignment_title,agent_sub,
      site_id,site_label,starts_at,ends_at,title,instructions,due_at)
    SELECT a.tenant_id,a.id,0,a.title,a.agent_sub,a.site_id,a.site_label,a.starts_at,a.ends_at,
      'Retard ' || n,'Vérifier la porte.',a.starts_at
    FROM gs_assignments a CROSS JOIN generate_series(1,101) AS series(n)
    WHERE a.tenant_id=$1 AND a.id=$2 RETURNING *
  ), journal AS (
    INSERT INTO gs_site_task_events (tenant_id,task_id,version,actor_sub,action,title,instructions,due_at)
    SELECT tenant_id,id,version,$3,'create',title,instructions,due_at FROM seeded RETURNING task_id
  ) SELECT task_id AS id FROM journal ORDER BY task_id`, [pageTenant, assignments[0].id, supervisorSub]);
  assert.equal(late.length, 101);
  const latePages = await agentWork(worker, "late", late.map(row => row.id));
  assert.deepEqual(latePages, ["late:2." + late[99].id]);
  await agentWork(outside, "late", []);
  const due = await call(supervision + "?filter=overdue", manager);
  assert.ok(validSiteTaskSnapshot(due, true, { ...firstPages, filter: "overdue" }));
  assert.equal(due.tasks_next, "overdue:2." + late[99].id);
  const tail = await call(supervision + "?filter=overdue&tasks=" + encodeURIComponent(due.tasks_next), manager);
  assert.ok(validSiteTaskSnapshot(tail, true, { tasks: [due.tasks_next], assignments: [], filter: "overdue" }));
  assert.deepEqual([...due.tasks, ...tail.tasks].map(row => row.id), late.map(row => row.id));
  assert.equal(tail.tasks_next, null);
  assert.equal(due.tasks_total, 101);
  assert.equal(tail.tasks_total, 101);
  assert.deepEqual(await filteredIds(outsideSupervisor, "overdue"), []);
  // From the same pending snapshot either the agent's read or the
  // supervisor's revision can win. Exactly one event must be appended.
  {
    const row = tail.tasks[0];
    const read = { ...accept, taskId: row.id, version: row.version };
    const edit = { ...revise, taskId: row.id, version: row.version, expectedStatus: row.status };
    const [reading, updating] = await Promise.all([
      invoke(portal, worker, "POST", read), invoke(supervision, manager, "POST", edit)
    ]);
    assert.deepEqual([reading.status, updating.status].sort(), [200, 409]);
    const readWon = reading.status === 200;
    assert.ok(matchesTaskReceipt(readWon ? read : edit, 200, (readWon ? reading : updating).payload));
    const journal = await pool.query(`
      SELECT action, version FROM gs_site_task_events
      WHERE tenant_id=$1 AND task_id=$2 ORDER BY id`, [pageTenant, row.id]);
    assert.deepEqual(journal.rows, [{ action: "create", version: 1 },
      readWon ? { action: "acknowledge", version: 1 } : { action: "revise", version: 2 }]);
  }
  // Shorten one snapshot without changing its deadline or immutable journal.
  // Its original end now takes precedence over cancellation and site closure.
  const ended = late[0].id;
  await pool.query("UPDATE gs_site_tasks SET ends_at=starts_at+interval '1 minute' WHERE tenant_id=$1 AND id=$2",
    [pageTenant, ended]);
  await expectInactive([[ended, "ended"]], manager);
  await call(schedules, manager, 200, { id: assignments[0].id, action: "cancel" }, "PATCH");
  await call(sites, manager, 200, { id: yard.id, action: "setActive", active: false }, "PATCH");
  // The acknowledged task moved beyond 14 days stays outside all four pages.
  await expectInactive([
    ...tasks.filter(row => row.id !== taskId).map(row => [row.id, "cancelled"]),
    ...late.map(row => [row.id, row.id === ended ? "ended" : "cancelled"]),
    [added.id, "site_inactive"],
  ], manager);
  assert.deepEqual((await call(portal, worker)).tasks, []);
  await agentWork(worker, "late", []);
  await agentWork(worker, "pending", []);
  await call(supervision + "?filter=inactive&tasks=" + encodeURIComponent(due.tasks_next), manager, 400);
  await call(shifts, worker, 200, { action: "stop" });
}
