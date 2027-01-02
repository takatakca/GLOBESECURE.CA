import test from "node:test";
import assert from "node:assert/strict";
import { supervisorPageParams, supervisorAssignmentPage } from "../lib/supervisor-assignment-page.mjs";

const id = "123e4567-e89b-42d3-a456-426614174000";
const parse = value => supervisorPageParams(new URLSearchParams(value));

test("supervisor can navigate either list, never choose the tenant or page size", () => {
  assert.deepEqual(parse(""), { after: null, rosterPage: 1 });
  assert.deepEqual(parse("after=" + id + "&rosterPage=2"), { after: id, rosterPage: 2 });
  for (const bad of ["after=", "after=a", "after=" + id + "&after=" + id, "rosterPage=0",
    "rosterPage=01", "rosterPage=1&rosterPage=2", "rosterPage=1e2", "rosterPage=1.5",
    "rosterPage=9007199254740991", "tenant_id=other", "agent_sub=person", "limit=500"]) {
    assert.equal(parse(bad), null);
  }
});

test("missing anchors stop the read, empty pages still return the requested roster", async () => {
  const page = { after: id, rosterPage: 2 };
  let queries = 0;
  const missing = { query: async () => { queries++; return { rows: [] }; } };
  assert.equal(await supervisorAssignmentPage(missing, "org", page), null);
  assert.equal(queries, 1);
  const rows = Array.from({ length: 201 }, (_, i) => ({ agent_sub: String(i) }));
  const pool = { async query(sql, params) {
    if (params[1] === id) return { rows: [{ id: null }] };
    assert.deepEqual(params, ["org", 201, 200]);
    return { rows };
  }};
  assert.deepEqual(await supervisorAssignmentPage(pool, "org", page), {
    assignments: [], next_after: null, roster: rows.slice(0, 200), roster_page: 2, roster_has_more: true
  });
});
