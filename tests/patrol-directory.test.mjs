import test from "node:test";
import assert from "node:assert/strict";
import { parseDirectoryQuery, checkpointPage, readCheckpointPage, readVisitPage } from "../lib/patrol-directory.mjs";

const siteId = "f484b3bb-0198-40e0-b723-85826c60f3b5";
const after = "a4a9a830-54e7-47f1-99fe-e30e5aa1a692";
const parse = query => parseDirectoryQuery(new URLSearchParams(query));

test("directory requests without a day preserve their site, view and page boundary", () => {
  assert.deepEqual(parse(""), { siteId: null, after: null });
  assert.deepEqual(parse({ after }), { siteId: null, after });
  assert.deepEqual(parse({ siteId }), { siteId, after: null });
  assert.deepEqual(parse({ siteId, after }), { siteId, after });
  for (const view of ["points","visits"]) {
    assert.deepEqual(parse({ view, siteId, after }), { view, siteId, after });
  }
  for (const bad of ["view=", "view=visit", "view=visits&%76iew=points", "view=visits&agent_sub=x"]) {
    assert.equal(parse(bad), null);
  }
  for (const invalid of ["after=", "siteId=x", "limit=500", "tenant_id=other",
    "siteId="+siteId+"&siteId="+siteId, "after="+after+"&%61fter="+after]) {
    assert.equal(parse(invalid), null);
  }
});

test("visit paging does not confuse invalid, empty, exact and overflowing pages", async () => {
  const query = { siteId, after };
  const page = rows => readVisitPage({ async query(_sql, args) {
    assert.deepEqual(args, ["demo", siteId, after, 101, null]);
    return { rows };
  }}, "demo", query);
  assert.equal(await page([]), null);
  assert.deepEqual(await page([{ id: null }]), { visits: [], next_after: null });
  const visits = Array.from({ length: 100 }, (_, i) => ({ id: String(i) }));
  assert.deepEqual(await page(visits), { visits, next_after: null });
  assert.deepEqual(await page([...visits, { id: "extra" }]), { visits, next_after: "99" });
});

test("only a non-final page gets a cursor, never the extra row", () => {
  const rows = Array.from({ length: 201 }, (_, id) => ({ id: String(id) }));
  for (const size of [0, 1, 199, 200]) {
    const input = rows.slice(0, size);
    assert.deepEqual(checkpointPage(input), { checkpoints: input, next_after: null });
  }
  const page = checkpointPage(rows);
  assert.equal(page.checkpoints.length, 200);
  assert.equal(page.next_after, rows[199].id);
  assert.equal(rows.length, 201);
});

test("an unavailable cursor never falls back to an unfiltered first page", async () => {
  let queries = 0;
  const pool = { async query(sql, args) {
    queries++;
    assert.deepEqual(args, ["demo", siteId, after]);
    return { rowCount: 0, rows: [] };
  }};
  assert.equal(await readCheckpointPage(pool, "demo", { siteId, after }), null);
  assert.equal(queries, 1);
});

test("the boundary keeps the database's submillisecond ordering and site scope", async () => {
  const instant = "2027-01-01 21:39:23.321987+00";
  const args = [];
  const pool = { async query(sql, values) {
    args.push(values);
    if (args.length === 1) return { rowCount: 1, rows: [{ instant }] };
    return { rowCount: 0, rows: [] };
  }};
  assert.deepEqual(await readCheckpointPage(pool, "demo", { siteId, after }),
    { checkpoints: [], next_after: null });
  assert.deepEqual(args, [["demo", siteId, after], ["demo", siteId, instant, after, 201]]);
});
