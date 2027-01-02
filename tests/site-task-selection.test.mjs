import assert from "node:assert/strict";
import test from "node:test";
import { parseSiteTaskPages, siteTaskSummary } from "../lib/site-task-pages.mjs";
import { listSiteTasks, TaskError } from "../lib/site-task-store.mjs";

const session = { tenant: "fixture", sub: "supervisor" };
const role = "globesecure_supervisor";
const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const choice = { id: id(1), assignment_version: "9007199254740993" };
const scope = choice.id + ":" + choice.assignment_version;
const pages = parseSiteTaskPages(new URLSearchParams({ assignment: scope, filter: "open" }), true);
const begin = "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY";

function fixture(directory, tasks = []) {
  const trace = [];
  const client = {
    async query(sql, values) {
      const query = sql.trim().replace(/\s+/g, " ");
      if ([begin, "COMMIT", "ROLLBACK"].includes(query)) return trace.push(query);
      if (query.includes("FROM gs_assignments a")) {
        trace.push("directory");
        assert.match(query, /a\.tenant_id=\$1/);
        assert.deepEqual(values, [session.tenant, 201, 0]);
        return { rows: directory.map(row => ({ page_total: String(directory.length), ...row })) };
      }
      if (query.includes("FROM gs_site_tasks t")) {
        trace.push("tasks");
        assert.match(query, /t\.tenant_id=\$1/);
        assert.match(query, /t\.assignment_id=\$5/);
        assert.match(query, /t\.assignment_version=\$6::bigint/);
        assert.deepEqual(values, [session.tenant, 101, 0, "open", choice.id, choice.assignment_version]);
        if (tasks instanceof Error) throw tasks;
        return { rows: tasks.map(row => ({ page_total: String(tasks.length), ...row })) };
      }
      assert.fail("Unexpected statement");
    },
    release() { trace.push("release"); }
  };
  return {
    trace,
    async connect() { trace.push("connect"); return client; },
    query() { assert.fail("A scoped read must use its own connection"); }
  };
}

test("one read-only snapshot binds the selected directory row and its full version to the task query", async () => {
  const directory = [{ id: id(2), assignment_version: "0" }, choice];
  const tasks = [{ id: id(3), assignment_id: choice.id, assignment_version: choice.assignment_version }];
  const pool = fixture(directory, tasks);
  const result = await listSiteTasks(pool, session, role, pages);
  assert.deepEqual(pool.trace, ["connect", begin, "directory", "tasks", "COMMIT", "release"]);
  assert.deepEqual(result.assignments, directory);
  assert.deepEqual(result.tasks, tasks);
  assert.equal(result.assignments_total, 2);
  assert.equal(result.tasks_total, 1);
  assert.equal(result.tasks_scope, scope);
  assert.equal(result.tasks_filter, "open");
});

test("the database count must agree on every row and fit the public integer range", async () => {
  for (const page_total of [undefined, null, "", "02", "1.5", "3", "9007199254740992", 2]) {
    const pool = fixture([choice], [{ id: id(3) }, { id: id(4), page_total }]);
    await assert.rejects(listSiteTasks(pool, session, role, pages),
      error => error instanceof TaskError && error.status === 503);
    assert.deepEqual(pool.trace, ["connect", begin, "directory", "tasks", "ROLLBACK", "release"]);
  }
});

test("the visible interval excludes the previous row and the lookahead", () => {
  for (const [key, total, page, length, truncated, expected] of [
    ["tasks", 0, 1, 0, false, "0 tâche"],
    ["tasks", 1, 1, 1, false, "1 tâche"],
    ["tasks", 203, 1, 100, true, "1 à 100 sur 203 tâches"],
    ["tasks", 203, 2, 100, true, "101 à 200 sur 203 tâches"],
    ["tasks", 203, 3, 3, false, "201 à 203 sur 203 tâches"],
    ["tasks", 101, 2, 1, false, "101 sur 101 tâches"],
    ["assignments", 203, 2, 3, false, "201 à 203 sur 203 affectations"],
    ["assignments", 203, 2, 2, false, ""]
  ]) {
    const data = { [key]: Array(length), [key + "_total"]: total,
      [key + "_page"]: page, [key + "_truncated"]: truncated };
    assert.equal(siteTaskSummary(data, key), expected);
  }
});

test("a stale, absent or off-page selection rolls back before reading any tasks", async () => {
  const otherPage = Array.from({ length: 200 }, (_, n) => ({ id: id(n + 2), assignment_version: "0" }));
  for (const rows of [[], [{ ...choice, id: id(2) }], [{ ...choice, assignment_version: "9007199254740992" }],
    [{ ...choice, assignment_version: "9007199254740994" }], [...otherPage, choice]]) {
    const pool = fixture(rows);
    await assert.rejects(listSiteTasks(pool, session, role, pages),
      error => error instanceof TaskError && error.status === 409);
    assert.deepEqual(pool.trace, ["connect", begin, "directory", "ROLLBACK", "release"]);
  }
});

test("task query failure rolls back and releases the connection once", async () => {
  const failure = new Error("fixture failure");
  const pool = fixture([choice], failure);
  await assert.rejects(listSiteTasks(pool, session, role, pages), error => error === failure);
  assert.deepEqual(pool.trace, ["connect", begin, "directory", "tasks", "ROLLBACK", "release"]);
});

test("an agent cannot bypass the parser with a supervisor assignment scope", async () => {
  const pool = fixture([choice]);
  await assert.rejects(listSiteTasks(pool, { ...session, sub: "agent" }, "globesecure_agent", pages),
    error => error instanceof TaskError && error.status === 400);
  assert.deepEqual(pool.trace, []);
});

test("unscoped list failures do not publish either list or return a broken transaction to the pool", async () => {
  const steps = [begin, "directory", "tasks", "COMMIT"];
  for (const stage of steps) {
    for (const failRollback of [true, false]) {
      const trace = [];
      const original = new Error("synthetic read failure");
      const client = {
        async query(sql) {
          const step = sql.includes("FROM gs_assignments a") ? "directory" :
            sql.includes("FROM gs_site_tasks t") ? "tasks" : sql;
          trace.push(step);
          if (step === stage) throw original;
          if (step === "ROLLBACK" && failRollback) throw new Error("synthetic disconnect");
          return { rows: [] };
        },
        release(discard) { trace.push(discard ? "discard" : "release"); }
      };
      const pool = { async connect() { return client; } };
      await assert.rejects(listSiteTasks(pool, session, role), error => error === original);
      assert.deepEqual(trace, [
        ...steps.slice(0, steps.indexOf(stage) + 1), "ROLLBACK", failRollback ? "discard" : "release"
      ]);
    }
  }
});

test("an invalid supervisor assignment cannot start a transaction", async () => {
  const pool = fixture([]);
  const invalid = { ...pages, tasks: { ...pages.tasks, scope: "unknown" } };
  await assert.rejects(listSiteTasks(pool, session, role, invalid),
    error => error instanceof TaskError && error.status === 400);
  assert.deepEqual(pool.trace, []);
});
