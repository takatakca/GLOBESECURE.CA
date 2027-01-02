import assert from "node:assert/strict";
import test from "node:test";
import { parseSiteTaskPages } from "../lib/site-task-pages.mjs";
import { listSiteTasks } from "../lib/site-task-store.mjs";

const session = { tenant: "fixture", sub: "supervisor" };
const role = "globesecure_supervisor";
const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const begin = "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY";

function fixture() {
  const trace = [];
  let live = { id: id(1), assignment_version: "12", agent_sub: "original" };
  return {
    trace,
    query() { assert.fail("Both supervisor reads must use a dedicated connection"); },
    async connect() {
      trace.push("connect");
      let snapshot;
      return {
        async query(sql, values) {
          const statement = sql.trim().replace(/\s+/g, " ");
          if (statement === begin) snapshot = live;
          if ([begin, "COMMIT", "ROLLBACK"].includes(statement)) {
            trace.push(statement);
            return;
          }
          const visible = snapshot ?? live;
          if (statement.includes("FROM gs_assignments a")) {
            trace.push(["directory", ...values]);
            // Another transaction commits a reassignment between the two reads.
            live = { ...live, assignment_version: "13", agent_sub: "replacement" };
            const rows = values[2] ? [{ id: id(3) }, visible] : [visible];
            return { rows: rows.map(row => ({ ...row, page_total: values[2] ? "401" : "1" })) };
          }
          assert.match(statement, /FROM gs_site_tasks t/);
          trace.push(["tasks", ...values]);
          const task = { id: id(2), assignment_id: visible.id, agent_sub: visible.agent_sub };
          const rows = values[2] ? [{ id: id(4) }, task] : [task];
          return { rows: rows.map(row => ({ ...row, page_total: values[2] ? "101" : "1" })) };
        },
        release() { trace.push("release"); }
      };
    }
  };
}

test("each unscoped supervisor list reads its directory and tasks from one snapshot", async () => {
  for (const filter of [null, "open", "overdue", "completed", "inactive"]) {
    const pool = fixture();
    const pages = filter ? parseSiteTaskPages(new URLSearchParams({ filter }), true) : undefined;
    const result = await listSiteTasks(pool, session, role, pages);
    assert.deepEqual(pool.trace, ["connect", begin, ["directory", session.tenant, 201, 0],
      ["tasks", session.tenant, 101, 0, filter], "COMMIT", "release"]);
    assert.equal(result.assignments[0].assignment_version, "12");
    assert.equal(result.assignments[0].agent_sub, "original");
    assert.equal(result.tasks[0].agent_sub, "original");
    assert.equal(result.tasks_filter, filter ?? undefined);
    assert.equal(Object.hasOwn(result, "tasks_scope"), false);
    const refreshed = await listSiteTasks(pool, session, role, pages);
    assert.equal(refreshed.assignments[0].assignment_version, "13");
    assert.equal(refreshed.tasks[0].agent_sub, "replacement");
  }
});

test("directory and task pages keep independent offsets and omit their predecessor rows", async () => {
  const pool = fixture();
  const pages = parseSiteTaskPages(new URLSearchParams({
    assignments: "3." + id(3), tasks: "open:2." + id(4), filter: "open"
  }), true);
  const result = await listSiteTasks(pool, session, role, pages);
  assert.deepEqual(pool.trace, ["connect", begin, ["directory", session.tenant, 202, 399],
    ["tasks", session.tenant, 102, 99, "open"], "COMMIT", "release"]);
  assert.equal(result.assignments_page, 3);
  assert.equal(result.tasks_page, 2);
  assert.deepEqual(result.assignments.map(row => row.id), [id(1)]);
  assert.deepEqual(result.tasks.map(row => row.id), [id(2)]);
});

test("an agent still reads only their own tasks in a single pool query", async () => {
  const calls = [];
  const pool = {
    connect() { assert.fail("The agent has no directory to read"); },
    async query(sql, values) {
      assert.match(sql, /t\.tenant_id=\$1 AND t\.agent_sub=\$2/);
      calls.push(values);
      return { rows: [{ id: id(2), page_total: "1" }] };
    }
  };
  const pages = parseSiteTaskPages(new URLSearchParams({ work: "pending" }), false);
  const result = await listSiteTasks(pool, { ...session, sub: "agent" }, "globesecure_agent", pages);
  assert.deepEqual(calls, [[session.tenant, "agent", 101, 0, "pending"]]);
  assert.deepEqual(result.tasks, [{ id: id(2) }]);
  assert.equal(Object.hasOwn(result, "assignments"), false);
});

test("a moved boundary in either unscoped list rolls back the pair", async () => {
  for (const key of ["assignments", "tasks"]) {
    const pool = fixture();
    const pages = parseSiteTaskPages(new URLSearchParams({
      assignments: "3." + id(key === "assignments" ? 7 : 3),
      tasks: "2." + id(key === "tasks" ? 8 : 4)
    }), true);
    await assert.rejects(listSiteTasks(pool, session, role, pages), error => error.status === 409);
    const steps = pool.trace.map(entry => Array.isArray(entry) ? entry[0] : entry);
    assert.deepEqual(steps, ["connect", begin, "directory",
      ...(key === "tasks" ? ["tasks"] : []), "ROLLBACK", "release"]);
  }
});
