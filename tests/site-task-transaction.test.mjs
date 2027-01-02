import assert from "node:assert/strict";
import test from "node:test";
import { saveSiteTask } from "../lib/site-task-store.mjs";

const role = "globesecure_supervisor";
const session = { tenant: "fixture", sub: "supervisor" };
const input = {
  action: "create", assignmentId: "123e4567-e89b-42d3-a456-426614174001", assignmentVersion: "0",
  title: "Entrée", instructions: "Vérifier la porte.", dueAt: "2028-01-01T15:00:00.000Z"
};
const task = {
  id: "123e4567-e89b-42d3-a456-426614174002", version: 1, status: "pending",
  title: input.title, instructions: input.instructions, proof: "", due_at: new Date(input.dueAt),
  assignment_id: input.assignmentId, assignment_version: input.assignmentVersion
};

// Simulate a database that accepts the task but reports a missing audit
// row, a duplicate, or a failed statement. Only one row permits a receipt.
function fixture(auditCount) {
  const trace = [];
  const client = {
    async query(sql) {
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) {
        trace.push(sql);
        return;
      }
      if (sql.includes("FOR SHARE OF s")) return { rows: [{ version: "0" }] };
      if (sql.includes("FROM gs_assignments") && sql.includes("FOR SHARE"))
        return { rows: [{ id: input.assignmentId }] };
      if (sql.includes("INSERT INTO gs_site_tasks")) {
        trace.push("task");
        return { rows: [task] };
      }
      if (sql.includes("INSERT INTO gs_audit")) {
        trace.push("audit");
        if (auditCount instanceof Error) throw auditCount;
        return { rowCount: auditCount };
      }
      assert.fail("Unexpected statement");
    },
    release() { trace.push("release"); }
  };
  return { trace, connect: async () => client };
}

test("a missing, duplicate or failed audit rolls back the site task without a receipt", async () => {
  for (const count of [0, 2, null, new Error("audit unavailable")]) {
    const pool = fixture(count);
    await assert.rejects(saveSiteTask(pool, session, role, input),
      count instanceof Error ? /audit unavailable/ : /Incomplete site task history/);
    assert.deepEqual(pool.trace, ["BEGIN", "task", "audit", "ROLLBACK", "release"]);
  }
});

test("exactly one audit commits and retains the existing task receipt", async () => {
  const pool = fixture(1);
  assert.deepEqual(await saveSiteTask(pool, session, role, input), task);
  assert.deepEqual(pool.trace, ["BEGIN", "task", "audit", "COMMIT", "release"]);
});

const revise = {
  action: "revise", taskId: task.id, version: task.version,
  title: "Entrée sud", instructions: "Fermer la porte sud.", dueAt: input.dueAt
};

function revisionFixture(lockedStatus) {
  const trace = [];
  const shift = {
    agent_sub: "agent", site_id: "123e4567-e89b-42d3-a456-426614174003",
    starts_at: new Date("2028-01-01T12:00:00Z"), ends_at: new Date("2028-01-01T20:00:00Z")
  };
  const client = {
    async query(sql, values) {
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) {
        trace.push(sql);
        return;
      }
      if (sql.includes("FROM gs_site_tasks") && sql.includes("FOR UPDATE")) {
        trace.push("lock task");
        assert.deepEqual(values, [session.tenant, task.id, null]);
        return { rows: [{ ...task, ...shift, status: lockedStatus }] };
      }
      if (sql.includes("FOR SHARE OF s")) {
        trace.push("site");
        return { rows: [{ version: input.assignmentVersion }] };
      }
      if (sql.includes("FROM gs_assignments") && sql.includes("FOR SHARE")) {
        trace.push("lock assignment");
        return { rows: [{ id: input.assignmentId, ...shift }] };
      }
      if (sql.includes("UPDATE gs_site_tasks")) {
        trace.push("revise");
        assert.deepEqual(values.slice(0, 5), [session.tenant, revise.title, revise.instructions, revise.dueAt, task.id]);
        return { rows: [{
          id: task.id, version: task.version + 1, status: "pending", proof: "",
          title: revise.title, instructions: revise.instructions, due_at: new Date(revise.dueAt)
        }] };
      }
      if (sql.includes("INSERT INTO gs_audit")) {
        trace.push("journal and audit");
        assert.ok(sql.includes("INSERT INTO gs_site_task_events"));
        assert.deepEqual(values, [session.tenant, task.id, 2, session.sub, null, "revise", "pending"]);
        return { rowCount: 1 };
      }
      assert.fail("Unexpected statement");
    },
    release() { trace.push("release"); }
  };
  return { trace, connect: async () => client };
}

test("an acknowledgement can change the locked status without advancing the instruction version", async () => {
  for (const [locked, displayed] of [
    ["acknowledged", "pending"], ["pending", "acknowledged"], ["completed", "acknowledged"],
    ["pending", undefined], ["acknowledged", undefined]
  ]) {
    const pool = revisionFixture(locked);
    const change = displayed === undefined ? revise : { ...revise, expectedStatus: displayed };
    await assert.rejects(saveSiteTask(pool, session, role, change), { status: 409 });
    assert.deepEqual(pool.trace, ["BEGIN", "lock task", "ROLLBACK", "release"]);
  }
});

test("a supervisor who reviewed the locked status can issue one new pending version", async () => {
  for (const expectedStatus of ["pending", "acknowledged"]) {
    const pool = revisionFixture(expectedStatus);
    const result = await saveSiteTask(pool, session, role, { ...revise, expectedStatus });
    assert.equal(result.id, task.id);
    assert.equal(result.version, 2);
    assert.equal(result.status, "pending");
    assert.deepEqual(pool.trace, ["BEGIN", "lock task", "lock assignment", "site", "revise",
      "journal and audit", "COMMIT", "release"]);
  }
});
