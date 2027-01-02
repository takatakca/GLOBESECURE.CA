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
