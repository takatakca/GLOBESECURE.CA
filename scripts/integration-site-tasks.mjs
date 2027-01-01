// Called only by integration-assignments.mjs with its guarded disposable database
// and loopback HTTP client. No database connection or session is created on import.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const supervision = "/api/supervision/tasks";
const portal = "/api/agent/tasks";
const schedules = "/api/supervision/assignments";
const sites = "/api/supervision/sites";
const shifts = "/api/agent/shifts";

export async function verifySiteTasks({ pool, session, invoke }) {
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
    return response.payload;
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
  const advance = { ...create, assignmentId: later.id, dueAt: future.startsAt };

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

  const { task } = await call(supervision, supervisor, 201, create);
  const planned = (await call(supervision, supervisor, 201, advance)).task;
  assert.equal(task.version, 1);
  assert.equal(task.status, "pending");
  const mine = await call(portal, agent);
  assert.deepEqual(mine.tasks.map(row => row.id), [task.id], "future work is not visible yet");
  assert.equal("assignments" in mine, false);
  const [pending] = mine.tasks;
  assert.equal(pending.assignment_id, assignment.id);
  assert.equal(pending.site_label, site.name);
  assert.equal(pending.can_act, false);
  assert.equal(pending.overdue, false);
  assert.equal("events" in pending, false);
  assert.equal("agent_sub" in pending, false);
  assert.deepEqual((await call(portal, colleague)).tasks, []);
  assert.deepEqual((await call(portal, outside)).tasks, []);
  const isolated = await call(supervision, outsideSupervisor);
  assert.deepEqual(isolated.tasks, []);
  assert.deepEqual(isolated.assignments, []);

  const ack = { action: "acknowledge", taskId: task.id, version: 1 };
  const complete = { ...ack, action: "complete", proof: "Porte vérifiée." };
  const revise = {
    action: "revise", taskId: task.id, version: 1, title: "Entrée sud",
    instructions: "Vérifier la porte sud.", dueAt: schedule.endsAt,
  };
  await call(portal, customer, 403, ack);
  await call(portal, agent, 409, ack);
  await call(supervision, outsideSupervisor, 404, revise);
  const start = {
    action: "start", consent: true, consentVersion: "2026-10-14",
    position: { latitude: 0, longitude: 0, accuracy: 10 },
  };
  for (const person of [agent, colleague, outside]) await call(shifts, person, 200, start);
  await call(portal, colleague, 404, ack);
  await call(portal, outside, 404, ack);
  await call(portal, agent, 404, { ...ack, taskId: randomUUID() });
  await call(portal, agent, 409, { ...ack, taskId: planned.id });
  assert.equal((await call(portal, agent)).tasks[0].can_act, true);
  await call(portal, agent, 400, { ...ack, proof: "unexpected" });
  await call(portal, agent, 409, complete);
  assert.equal((await call(portal, agent, 200, ack)).task.status, "acknowledged");
  await call(portal, agent, 409, ack);

  const revised = (await call(supervision, supervisor, 200, revise)).task;
  assert.equal(revised.status, "pending");
  assert.equal(revised.version, 2);
  await call(supervision, supervisor, 409, revise);
  await call(portal, agent, 409, ack);
  await call(portal, agent, 409, { ...complete, version: 2 });
  const acknowledged = (await call(portal, agent, 200, { ...ack, version: 2 })).task;
  assert.equal(acknowledged.version, 2);
  assert.equal(acknowledged.status, "acknowledged");
  await call(portal, agent, 409, complete);
  await call(portal, agent, 400, { ...complete, version: 2, proof: "x".repeat(501) });
  // The same subject still has an open shift elsewhere, and a colleague is on duty here.
  await call(shifts, agent, 200, { action: "stop" });
  assert.equal((await call(portal, agent)).tasks[0].can_act, false);
  await call(portal, agent, 409, { ...complete, version: 2 });
  const resumed = await call(shifts, agent, 200, start);
  const finish = () => invoke(portal, agent, "POST", { ...complete, version: 2 });
  const race = await Promise.all([finish(), finish()]);
  assert.deepEqual(race.map(result => result.status).sort(), [200, 409]);
  assert.equal(race.find(result => result.status === 200).payload.task.status, "completed");
  await call(supervision, supervisor, 409, { ...revise, version: 2 });

  const completed = (await call(supervision, supervisor)).tasks.find(row => row.id === task.id);
  assert.equal(completed.agent_sub, agentSub);
  assert.equal(completed.status, "completed");
  assert.equal(completed.proof, complete.proof);
  assert.deepEqual(completed.events.map(e => [e.action, e.version, e.actor_sub]), [
    ["create", 1, supervisorSub], ["acknowledge", 1, agentSub], ["revise", 2, supervisorSub],
    ["acknowledge", 2, agentSub], ["complete", 2, agentSub],
  ]);
  for (const event of completed.events) {
    const source = event.version === 1 ? create : revise;
    assert.equal(event.title, source.title);
    assert.equal(event.instructions, source.instructions);
    assert.equal(new Date(event.due_at).toISOString(), source.dueAt);
    assert.ok(Number.isFinite(Date.parse(event.created_at)));
  }
  assert.equal(completed.events.at(-1).proof, complete.proof);
  const where = " WHERE tenant_id=$1 AND task_id=$2";
  const keys = [tenant, task.id];
  for (const statement of [
    "UPDATE gs_site_task_events SET title='Edited'",
    "DELETE FROM gs_site_task_events",
  ]) await assert.rejects(pool.query(statement + where, keys), { code: "55000" });
  const saved = await pool.query("SELECT shift_id FROM gs_site_task_events" + where + " ORDER BY id", keys);
  assert.equal(saved.rowCount, 5, "exactly one event per accepted change");
  assert.equal(saved.rows.at(-1).shift_id, resumed.shift.id);

  // Bring the future shift into the present under a different agent. Neither the
  // old task nor a stale supervisor form may follow it into the new agent's inbox.
  await call(schedules + "/reschedule", supervisor, 200, {
    ...future, assignmentId: later.id, agentSub: "task-colleague", startsAt: schedule.startsAt,
  });
  await call(supervision, supervisor, 409, advance);
  await call(supervision, supervisor, 409, { ...revise, taskId: planned.id, dueAt: advance.dueAt });
  assert.deepEqual((await call(portal, colleague)).tasks, []);
  await call(portal, colleague, 404, { ...ack, taskId: planned.id });
  await call(portal, agent, 409, { ...ack, taskId: planned.id });
  const current = (await call(supervision, supervisor)).assignments.find(row => row.id === later.id);
  assert.match(current.assignment_version, /^[1-9]\d*$/);
  const replacement = (await call(supervision, supervisor, 201, {
    ...advance, assignmentVersion: current.assignment_version, title: "Nouvelle consigne",
  })).task;
  const newAck = { ...ack, taskId: replacement.id };
  const visible = async () => (await call(portal, colleague)).tasks.map(row => row.id);
  assert.deepEqual(await visible(), [replacement.id]);
  await call(sites, supervisor, 200, { id: site.id, action: "setActive", active: false }, "PATCH");
  assert.deepEqual(await visible(), []);
  await call(portal, colleague, 409, newAck);
  await call(sites, supervisor, 200, { id: site.id, action: "setActive", active: true }, "PATCH");
  assert.deepEqual(await visible(), [replacement.id]);
  await call(schedules, supervisor, 200, { id: later.id, action: "cancel" }, "PATCH");
  assert.deepEqual(await visible(), []);
  await call(portal, colleague, 409, newAck);
  for (const person of [agent, colleague, outside]) await call(shifts, person, 200, { action: "stop" });
}
