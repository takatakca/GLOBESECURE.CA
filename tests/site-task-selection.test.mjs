import assert from "node:assert/strict";
import test from "node:test";
import { parseSiteTaskPages } from "../lib/site-task-pages.mjs";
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
        return { rows: directory };
      }
      if (query.includes("FROM gs_site_tasks t")) {
        trace.push("tasks");
        assert.match(query, /t\.tenant_id=\$1/);
        assert.match(query, /t\.assignment_id=\$5/);
        assert.match(query, /t\.assignment_version=\$6::bigint/);
        assert.deepEqual(values, [session.tenant, 101, 0, "open", choice.id, choice.assignment_version]);
        if (tasks instanceof Error) throw tasks;
        return { rows: tasks };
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
  assert.equal(result.tasks_scope, scope);
  assert.equal(result.tasks_filter, "open");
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
