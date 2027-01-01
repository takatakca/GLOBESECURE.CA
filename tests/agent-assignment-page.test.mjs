import test from "node:test";
import assert from "node:assert/strict";
import { agentAssignmentPage, parseAssignmentPage } from "../lib/agent-assignment-page.mjs";

const id = "df72db18-fc4a-45e2-8ce7-e4734dcd7ed4";
const parse = text => parseAssignmentPage(new URLSearchParams(text));

test("only a single optional assignment cursor can scope the agent view", () => {
  assert.deepEqual(parse(""), { after: null });
  assert.deepEqual(parse("after="+id), { after: id });
  for (const bad of ["after", "after=x", "after="+id+"&after="+id, "limit=250",
    "agent_sub=other", "tenant_id=other", "after="+id+"&tenant=other"]) {
    assert.equal(parse(bad), null);
  }
});

function read(rows, after = id) {
  const pool = {
    async query(sql, args) {
      assert.deepEqual(args, ["example-tenant", "example-agent", after, 101]);
      return { rows };
    }
  };
  return agentAssignmentPage(pool, "example-tenant", "example-agent", after);
}

test("distinguish a missing anchor from a valid empty page", async () => {
  assert.equal(await read([]), null);
  for (const after of [id, null]) {
    assert.deepEqual(await read([{ id: null }], after), { assignments: [], next_after: null });
  }
});

test("keep cancelled assignments and use the last displayed row as the next cursor", async () => {
  const rows = Array.from({ length: 101 }, (_, n) => ({ id: String(n), status: n % 2 ? "cancelled" : "scheduled" }));
  const assignments = rows.slice(0, 100);
  assert.deepEqual(await read(assignments), { assignments, next_after: null });
  assert.deepEqual(await read(rows, null), { assignments, next_after: "99" });
});
