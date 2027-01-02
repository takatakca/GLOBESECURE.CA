import test from "node:test";
import assert from "node:assert/strict";
import { parseSiteTaskPages, siteTaskPage, validSiteTaskPage } from "../lib/site-task-pages.mjs";

const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const parse = (query, supervisor = false) => parseSiteTaskPages(new URLSearchParams(query), supervisor);

test("page selectors belong to one list and use a canonical page and UUID", () => {
  const task = "2." + id(100);
  const assignment = "3." + id(400);
  assert.deepEqual(parse(""), { tasks: { number: 1, after: null, limit: 101, offset: 0 } });
  assert.deepEqual(parse({ tasks: task, assignments: assignment }, true), {
    tasks: { number: 2, after: id(100), limit: 102, offset: 99 },
    assignments: { number: 3, after: id(400), limit: 202, offset: 399 },
  });
  assert.equal(parse({ assignments: assignment }), null);
  for (const key of ["tasks", "assignments"]) {
    for (const value of ["", "2", task + ".x", "2.missing", "2." + id(1) + " ",
      ...["", "0", "1", "02", "+2", "-2", "2e1", "9".repeat(40)].map(n => n + "." + id(1))]) {
      assert.equal(parse({ [key]: value }, true), null);
    }
    assert.equal(parse([[key, task], [key, task]], true), null);
  }
  assert.equal(parse({ tenant: "other" }, true), null);
});

test("only supervisors can select one task filter and assignment cursors stay independent", () => {
  const after = "2." + id(100);
  const assignments = "3." + id(400);
  for (const filter of ["open", "overdue", "completed", "inactive"]) {
    const tasks = filter + ":" + after;
    assert.equal(parse({ filter }), null);
    assert.equal(parse({ filter, tasks }), null);
    assert.deepEqual(parse({ filter }, true).tasks,
      { number: 1, after: null, limit: 101, offset: 0, filter });
    assert.deepEqual(parse({ tasks, assignments, filter }, true), {
      tasks: { number: 2, after: id(100), limit: 102, offset: 99, filter },
      assignments: { number: 3, after: id(400), limit: 202, offset: 399 },
    });
    for (const bad of [{ tasks }, { filter, tasks: after }, { filter, assignments: tasks },
      { filter, tasks: filter + ":" + tasks }, [["filter", filter], ["filter", filter]]]) {
      assert.equal(parse(bad, true), null);
    }
  }
  for (const filter of ["", "all", "Open", "pending", "overdue ", "closed"]) {
    assert.equal(parse({ filter }, true), null);
  }
  assert.equal(parse({ filter: "open", tasks: "overdue:" + after }, true), null);
  assert.equal(parse({ filter: "inactive", tasks: "completed:" + after }, true), null);
  assert.equal(parse({ filter: "completed", tasks: "inactive:" + after }, true), null);
  assert.equal(parse("filter=open&%66ilter=completed", true), null);
});

test("only supervisors may select one lowercase assignment UUID and canonical bigint version", () => {
  const key = "ac29e63d-f7b4-4627-83c2-000000000001";
  for (const version of ["0", "9007199254740993", "9223372036854775807"]) {
    const assignment = key + ":" + version;
    assert.deepEqual(parse({ assignment }, true).tasks,
      { number: 1, after: null, limit: 101, offset: 0, scope: assignment });
    assert.equal(parse({ assignment }), null);
    assert.equal(parse({ assignment, work: "late" }), null);
    assert.equal(parse({ assignment, filter: "inactive" }, true), null);
    assert.equal(parse([["assignment", assignment], ["assignment", assignment]], true), null);
  }
  for (const assignment of ["", key, key.toUpperCase() + ":1", "invalid:1", " " + key + ":1",
    ...["", "00", "01", "-1", "+1", "1e2", "1 ", "1:2", "9223372036854775808"].map(v => key + ":" + v)]) {
    assert.equal(parse({ assignment }, true), null);
  }
});

test("assignment and filter scope precede task cursors and leave the directory independent", () => {
  const scope = id(1) + ":9007199254740993";
  const stale = id(1) + ":9007199254740992";
  const source = Array.from({ length: 101 }, (_, i) => ({ id: id(i + 1) }));
  for (const filter of [undefined, "open", "overdue", "completed"]) {
    const query = { assignment: scope, ...(filter ? { filter } : {}), assignments: "2." + id(200) };
    const first = parse(query, true);
    assert.deepEqual(first.assignments, { number: 2, after: id(200), offset: 199, limit: 202 });
    const result = siteTaskPage("tasks", source, first.tasks);
    const suffix = (filter ? filter + ":" : "") + "2." + id(100);
    const tasks = scope + ":" + suffix;
    assert.equal(result.tasks_scope, scope);
    assert.equal(result.tasks_next, tasks);
    assert.equal(validSiteTaskPage(result, "tasks", [], filter, scope), true);
    assert.equal(validSiteTaskPage({ ...result, tasks_next: suffix }, "tasks", [], filter, scope), false);
    const second = parse({ ...query, tasks }, true);
    const last = siteTaskPage("tasks", source.slice(second.tasks.offset), second.tasks);
    assert.deepEqual(last.tasks, [source[100]]);
    assert.equal(last.tasks_scope, scope);
    assert.equal(validSiteTaskPage(last, "tasks", [tasks], filter, scope), true);
    for (const cursor of [suffix, stale + ":" + suffix, scope + ":inactive:2." + id(100)]) {
      assert.equal(parse({ ...query, tasks: cursor }, true), null);
      assert.equal(validSiteTaskPage(last, "tasks", [cursor], filter, scope), false);
    }
    assert.equal(parse({ tasks }, true), null);
    assert.equal(parse({ ...query, assignments: tasks }, true), null);
    const plain = siteTaskPage("tasks", [], parse(filter ? { filter } : {}, true).tasks);
    const empty = siteTaskPage("tasks", [], first.tasks);
    assert.equal(Object.hasOwn(plain, "tasks_scope"), false);
    assert.deepEqual(empty, { ...plain, tasks_scope: scope });
    assert.equal(validSiteTaskPage(empty, "tasks", [], filter, scope), true);
    assert.equal(validSiteTaskPage(plain, "tasks", [], filter, scope), false);
    assert.equal(validSiteTaskPage(empty, "tasks", [], filter), false);
    assert.equal(validSiteTaskPage(empty, "tasks", [], filter, stale), false);
  }
});

test("agent work lists keep their own selector and cursor across pages", () => {
  const source = Array.from({ length: 101 }, (_, i) => ({ id: id(i + 1) }));
  const boundary = "2." + id(100);
  for (const work of ["pending", "acknowledged", "late", "done"]) {
    const tasks = work + ":" + boundary;
    const other = work === "pending" ? "acknowledged" : "pending";
    const first = parse({ work });
    assert.deepEqual(first, { tasks: { number: 1, after: null, limit: 101, offset: 0, filter: work } });
    const page = siteTaskPage("tasks", source, first.tasks);
    assert.equal(page.tasks_filter, work);
    assert.equal(page.tasks_next, tasks);
    assert.equal(validSiteTaskPage(page, "tasks", [], work), true);
    assert.equal(validSiteTaskPage({ ...page, tasks_next: boundary }, "tasks", [], work), false);
    const second = parse({ work, tasks });
    assert.deepEqual(second, { tasks: { number: 2, after: id(100), limit: 102, offset: 99, filter: work } });
    const last = siteTaskPage("tasks", source.slice(second.tasks.offset), second.tasks);
    assert.deepEqual(last.tasks, [source[100]]);
    assert.equal(last.tasks_filter, work);
    assert.equal(last.tasks_next, null);
    assert.equal(validSiteTaskPage(last, "tasks", [tasks], work), true);
    assert.equal(validSiteTaskPage(last, "tasks", [other + ":" + boundary], work), false);
    for (const supervisor of [true, false]) {
      assert.equal(parse({ filter: work }, supervisor), null);
      assert.equal(parse({ work, filter: "open" }, supervisor), null);
    }
    assert.equal(parse({ work }, true), null);
    assert.equal(parse({ work, tasks }, true), null);
    for (const invalid of [{ tasks }, { work, tasks: boundary }, { work: other, tasks },
      { work, assignments: boundary }, [["work", work], ["work", work]]]) assert.equal(parse(invalid), null);
  }
  for (const work of ["", "all", "Late", "done ", "open", "overdue", "completed", "inactive"]) {
    assert.equal(parse({ work }), null);
  }
  assert.equal(parse("work=late&%77ork=pending"), null);
});

test("filtered pages echo their scope even when empty and keep it across both cursor boundaries", () => {
  const source = Array.from({ length: 201 }, (_, i) => ({ id: id(i + 1) }));
  const plain = siteTaskPage("tasks", [], parse({}, true).tasks);
  assert.equal(Object.hasOwn(plain, "tasks_filter"), false);
  assert.equal(validSiteTaskPage(plain, "tasks", [], "open"), false);
  for (const filter of ["open", "overdue", "completed", "inactive"]) {
    const first = parse({ filter }, true);
    const empty = siteTaskPage("tasks", [], first.tasks);
    assert.deepEqual(empty, { ...plain, tasks_filter: filter });
    assert.equal(validSiteTaskPage(empty, "tasks", [], filter), true);
    assert.equal(validSiteTaskPage(empty, "tasks", []), false);
    assert.equal(validSiteTaskPage(empty, "tasks", [], filter === "open" ? "overdue" : "open"), false);
    assert.equal(Object.hasOwn(siteTaskPage("assignments", [], first.assignments), "tasks_filter"), false);
    const path = [];
    for (const i of [0, 1, 2]) {
      const spec = i ? parse({ filter, tasks: path.at(-1) }, true).tasks : first.tasks;
      const result = siteTaskPage("tasks", source.slice(spec.offset, spec.offset + spec.limit), spec);
      assert.equal(result.tasks_filter, filter);
      assert.deepEqual(result.tasks, source.slice(100 * i, 100 * (i + 1)));
      assert.equal(validSiteTaskPage(result, "tasks", path, filter), true);
      const next = i === 2 ? null : filter + ":" + (i + 2) + "." + result.tasks.at(-1).id;
      assert.equal(result.tasks_next, next);
      if (next) {
        assert.equal(validSiteTaskPage({ ...result, tasks_next: next.split(":")[1] }, "tasks", path, filter), false);
        path.push(next);
      }
    }
    const last = { ...empty, tasks: [source.at(-1)], tasks_page: 3 };
    assert.equal(validSiteTaskPage(last, "tasks", [path[1], path[0]], filter), false);
    assert.equal(validSiteTaskPage(last, "tasks", [path[0], filter + ":3." + id(100)], filter), false);
  }
});

for (const [key, size] of [["tasks", 100], ["assignments", 200]]) {
  test(key + " preserve every item at the boundary without returning either lookaround row", () => {
    for (const count of [0, 1, size - 1, size, size + 1, size * 2, size * 2 + 1]) {
      const source = Array.from({ length: count }, (_, i) => ({ id: id(i + 1) }));
      const seen = [];
      const path = [];
      for (let i = 0; i < Math.max(1, Math.ceil(count / size)); i++) {
        const spec = parse(i ? { [key]: path.at(-1) } : {}, true)[key];
        const result = siteTaskPage(key, source.slice(spec.offset, spec.offset + spec.limit), spec);
        assert.equal(validSiteTaskPage(result, key, path), true);
        seen.push(...result[key]);
        assert.equal(result[key + "_truncated"], seen.length < count);
        if (seen.length < count) path.push(result[key + "_next"]);
        else assert.equal(result[key + "_next"], null);
      }
      assert.deepEqual(seen, source);
    }
  });

  test(key + " fail closed on changed boundaries, empty later pages and contradictory responses", () => {
    const path = ["2." + id(size)];
    const page = parse({ [key]: path[0] }, true)[key];
    const previous = { id: id(size) };
    const first = { id: id(size + 1) };
    for (const rows of [[], [previous], [{ id: id(9) }, first]]) {
      assert.equal(siteTaskPage(key, rows, page), null);
    }
    const valid = siteTaskPage(key, [previous, first], page);
    for (const changes of [
      { [key]: [] }, { [key]: [first, first] }, { [key]: [previous] }, { [key]: [null] },
      { [key + "_page"]: 1 }, { [key + "_next"]: path[0] }, { [key + "_truncated"]: true },
      { [key]: Array.from({ length: size + 1 }, (_, i) => ({ id: id(size + 1 + i) })) },
    ]) assert.equal(validSiteTaskPage({ ...valid, ...changes }, key, path), false);
  });
}
