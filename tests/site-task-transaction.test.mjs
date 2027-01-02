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
