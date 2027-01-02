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

test("the scoped anchor on the empty sentinel is independent of global updates", async () => {
  const checked_at = "2027-01-02T04:00:00.000Z";
  const item = { notice: false, page_after: id, id: null, checked_at };
  const update = { notice: true, page_after: null, id, checked_at, updated_at: checked_at,
    kind: "created", title: "Ronde", site_label: "Site", status: "scheduled",
    starts_at: "2027-01-02T12:00:00.000Z", ends_at: "2027-01-02T20:00:00.000Z" };
  const agenda = rows => agentAssignmentPage({ query: async () => ({ rows }) }, "tenant", "agent", id, true);
  const page = await agenda([item, update]);
  assert.equal(page.after, id);
  assert.deepEqual(page.assignments, []);
  assert.equal(page.updates[0].id, id);
  assert.equal("page_after" in page.updates[0], false);
  assert.equal(await agenda([]), null);
  await assert.rejects(agenda([update]));
  await assert.rejects(agenda([{ ...item, page_after: null }, update]));
  await assert.rejects(agenda([{ ...item, page_after: id.toUpperCase() }]));
  await assert.rejects(agenda([item, { ...item, id }]));
});
