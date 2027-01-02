import test from "node:test";
import assert from "node:assert/strict";
import { patrolPageParams, validPatrolPage } from "../lib/agent-patrol.mjs";
import { agentPatrolPage } from "../lib/agent-patrol-page.mjs";

const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const session = { tenant: "org", sub: "agent" };
const query = raw => patrolPageParams(new URLSearchParams(raw));
const source = Array.from({ length: 101 }, (_, i) => ({
  id: id(i), assignment_matches: true, assignment_status: "scheduled", status: "scheduled",
  due_at: new Date("2026-01-01T00:00:00Z"), grace_minutes: 15, visit_at: new Date("2026-01-01T00:05:00Z"),
  assignment_title: "Patrol", checkpoint_label: "Door", site_name: "Site",
  agent_sub: "agent", assignment_id: id(500), checkpoint_id: id(i + 200)
}));
const read = (rows, raw, checked = "2026-01-01T00:05:00.000Z") => agentPatrolPage({ query: async (_sql, params) => {
  assert.deepEqual(params, ["org", "agent", query(raw).after, 101]);
  return { rows: query(raw).legacy ? rows : rows.map(row => ({ page_after: params[2], ...row })) };
} }, session, query(raw), () => Date.parse(checked));

test("only explicit agent page navigation is accepted", () => {
  assert.deepEqual(query(""), { legacy: true, after: null });
  assert.deepEqual(query("view=page&after=" + id(10)), { legacy: false, after: id(10) });
  for (const raw of ["after=" + id(1), "view=page&after=", "view=page&view=page",
    "view=page&tenant=other", "view=page&agent=a", "view=page&format=csv", "view=page&limit=200"]) {
    assert.equal(query(raw), null);
  }
});

test("a missing anchor differs from a last page with no more eligible visits", async () => {
  const request = "view=page&after=" + id(1);
  assert.equal(await read([], request), null);
  const empty = await read([{ id: null }], "view=page&after=" + id(1).toUpperCase());
  assert.deepEqual(empty.plans, []);
  assert.equal(empty.after, id(1));
  assert.equal(validPatrolPage(empty, [id(1)]), true);
  await assert.rejects(read([{ id: null, page_after: id(2) }], request));
  await assert.rejects(read([{ id: null }, source[2]], request));
  await assert.rejects(read([source[2], { ...source[3], page_after: id(2) }], request));
});

test("legacy overflow stays closed and paged results contain only display fields", async () => {
  assert.deepEqual(await read(source, ""), { overflow: true });
  const legacy = await read(source.slice(0, 100), "");
  assert.equal(legacy.plans[0].agent_sub, "agent");
  assert.equal("page_after" in legacy.plans[0], false);
  assert.equal("after" in legacy, false);
  assert.equal("next_after" in legacy, false);
  const page = await read(source, "view=page");
  assert.equal(page.after, null);
  assert.equal(page.plans.length, 100);
  assert.equal(page.next_after, id(99));
  assert.equal(validPatrolPage(page, []), true);
  assert.equal(validPatrolPage(page, [id(99)]), false);
  assert.equal(validPatrolPage({ ...page, next_after: id(100) }, []), false);
  const [item] = page.plans;
  assert.equal(item.display_status, "completed");
  assert.deepEqual(Object.keys(item).sort(), ["assignment_title", "checkpoint_label", "display_status",
    "due_at", "grace_minutes", "id", "site_name", "visit_at"]);
  for (const plans of [[item, item], [{ ...item, display_status: "reschedule" }], [{ ...item, visit_at: null }],
    [{ ...item, due_at: "invalid" }], [{ ...item, grace_minutes: 4 }]]) {
    assert.equal(validPatrolPage({ ...page, next_after: null, plans }, []), false);
  }
});

test("the response uses the database milliseconds on both edges of the control window", async () => {
  const plan = { ...source[0], due_at: new Date("2026-01-01T00:00:00.789Z"), visit_at: null };
  for (const [checked, state] of [
    ["2025-12-31T23:50:00.788Z", "upcoming"], ["2025-12-31T23:50:00.789Z", "due"],
    ["2026-01-01T00:15:00.789Z", "due"], ["2026-01-01T00:15:00.790Z", "overdue"]
  ]) {
    const page = await read([plan], "view=page", checked);
    assert.equal(page.checked_at, checked);
    assert.equal(page.plans[0].due_at, plan.due_at.toISOString());
    assert.equal(page.plans[0].display_status, state);
    assert.ok(validPatrolPage(page, []));
  }
});

test("a broken projection never returns a partial page or exposes a different agent", async () => {
  for (const change of [
    { agent_sub: "other" }, { assignment_matches: false }, { assignment_status: "cancelled" },
    { status: "cancelled" }, { checkpoint_label: "" }, { visit_at: new Date("2026-01-01T00:05:00.001Z") }
  ]) {
    await assert.rejects(read([source[0], { ...source[1], ...change }], "view=page"));
  }
  await assert.rejects(read([source[0]], "view=page&after=" + id(0).toUpperCase()));
});
