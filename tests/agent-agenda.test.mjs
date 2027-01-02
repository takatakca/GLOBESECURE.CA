import test from "node:test";
import assert from "node:assert/strict";
import { parseAssignmentPage } from "../lib/agent-assignment-page.mjs";
import { agendaPath, validAgentAgenda } from "../lib/agent-agenda.mjs";

const id = n => "de3259ab-129f-4610-8301-" + String(n).padStart(12, "0");
const checked = "2026-11-04T15:00:00.000Z";
const cutoff = "2026-10-28T15:00:00.000Z";
const earlier = "2026-10-28T14:59:59.999Z";
const row = n => ({
  id: id(n), title: "Quart de jour", site_label: "Site test", status: "scheduled",
  starts_at: "2026-11-05T14:00:00.000Z", ends_at: "2026-11-05T22:00:00.000Z"
});
const update = n => ({ ...row(n), kind: "created", updated_at: checked });
const empty = { assignments: [], after: null, next_after: null, updates: [], has_more_updates: false, checked_at: checked };
const valid = (changes, path = [null]) => validAgentAgenda({ ...empty, ...changes }, path);

test("only a path starting at the first page and containing distinct UUIDs can be requested", () => {
  assert.equal(agendaPath([null]), "/api/agent/assignments?view=updates");
  assert.equal(agendaPath([null,id(1),id(2)]), "/api/agent/assignments?view=updates&after=" + id(2));
  assert.equal(agendaPath([null,id(1),id(2).toUpperCase()]), "/api/agent/assignments?view=updates&after=" + id(2));
  for (const path of [null, [], [id(1)], [null, null], [null, "bad"], [null, id(1), id(1).toUpperCase()]]) {
    assert.equal(agendaPath(path), null);
    assert.equal(validAgentAgenda({ ...empty, after: path?.at(-1)?.toLowerCase() ?? null }, path), false);
  }
});

test("every agenda page echoes only the final requested cursor in lowercase", () => {
  const path = [null, id(1), id(2).toUpperCase()];
  for (const assignments of [[], [row(3)]]) {
    const first = { ...empty, assignments };
    const later = { ...first, after: id(2) };
    assert.equal(validAgentAgenda(first, [null]), true);
    assert.equal(validAgentAgenda(later, path), true);
    assert.equal(validAgentAgenda(later, [null]), false);
    for (const after of [null, undefined, id(1), id(4), id(2).toUpperCase(), [id(2)]]) {
      assert.equal(validAgentAgenda({ ...later, after }, path), false);
    }
    const missing = { ...first };
    delete missing.after;
    assert.equal(validAgentAgenda(missing, [null]), false);
    assert.equal(validAgentAgenda(missing, path), false);
  }
});

test("case variants cannot replay cursors, repeat notices or hide inconsistent assignments", () => {
  const alias = { ...row(1), id: id(1).toUpperCase() };
  const notice = { ...update(1), ...alias };
  assert.equal(valid({ after: id(1), assignments: [alias] }, [null, id(1)]), false);
  assert.equal(valid({ assignments: [row(1), alias] }), false);
  assert.equal(valid({ updates: [update(1), notice] }), false);
  assert.equal(valid({ assignments: [row(1)], updates: [{ ...notice, site_label: "Autre" }] }), false);
  assert.equal(valid({ assignments: [row(1)], updates: [update(1)] }), true);
});

test("updates are opt-in and use the existing optional assignment cursor", () => {
  const parse = text => parseAssignmentPage(new URLSearchParams(text));
  const after = "after=" + id(1);
  assert.deepEqual(parse(""), { after: null });
  assert.deepEqual(parse(after), { after: id(1) });
  assert.deepEqual(parse("after=" + id(1).toUpperCase()), { after: id(1).toUpperCase() });
  assert.deepEqual(parse("view=updates"), { after: null, updates: true });
  for (const query of [after + "&view=updates", "view=updates&" + after, "view=updates&after=" + id(1).toUpperCase()]) {
    assert.deepEqual(parse(query), { after: id(1), updates: true });
  }
  for (const query of [
    "view", "view=Updates", "updates=true", "view=updates&view=updates",
    "view=updates&after=bad", "view=updates&agent_sub=other", "view=updates&" + after + "&" + after
  ]) assert.equal(parse(query), null, query);
});

test("the agenda has an exact envelope and uses the final full-page assignment as cursor", () => {
  assert.equal(validAgentAgenda(empty, [null]), true);
  const assignments = Array.from({ length: 100 }, (_, n) => row(n));
  const next_after = assignments.at(-1).id;
  assert.equal(valid({ assignments, next_after }), true);
  assert.equal(valid({ assignments }), true);
  assert.equal(valid({ assignments, next_after: id(98) }), false);
  assert.equal(valid({ assignments: assignments.slice(1), next_after }), false);
  assert.equal(valid({ assignments: [...assignments, row(100)] }), false);
  assert.equal(valid({ assignments: [row(1), row(1)] }), false);
  assert.equal(valid({ after: id(2), assignments: [row(1)] }, [null, id(1), id(2)]), false);
  for (const bad of [
    null, [], { assignments: [], next_after: null }, { ...empty, agent_sub: "private" },
    { ...empty, checked_at: "2026-11-04T15:00:00Z" }, { ...empty, has_more_updates: 0 },
    { ...empty, assignments: {} }, { ...empty, updates: null }
  ]) assert.equal(validAgentAgenda(bad, [null]), false);
});

test("assignments ascend from the inclusive seven-day cutoff and expose only public row fields", () => {
  const oldest = { ...row(1), starts_at: cutoff, ends_at: "2026-10-28T16:00:00.000Z", status: "cancelled" };
  assert.equal(valid({ assignments: [oldest, row(2)] }), true);
  assert.equal(valid({ assignments: [row(2), oldest] }), false);
  assert.equal(valid({ assignments: [{ ...oldest, starts_at: earlier }] }), false);
  for (const change of [
    { id: "invalid" }, { status: "completed" }, { site_label: null }, { title: 12 }, { agent_sub: "private" },
    { starts_at: "2026-11-05T14:00:00Z" }, { ends_at: "2026-11-31T22:00:00.000Z" },
    { ends_at: row(1).starts_at }, { ends_at: checked }
  ]) assert.equal(valid({ assignments: [{ ...row(1), ...change }] }), false);
});

test("recent changes may include earlier pages and off-page items, newest first across the clock change", () => {
  const latest = { ...update(1), kind: "changed" };
  const oldest = { ...update(2), kind: "cancelled", status: "cancelled", updated_at: cutoff };
  assert.equal(valid({ after: id(1), assignments: [row(3)], updates: [latest, oldest] }, [null, id(1)]), true);
  assert.equal(valid({ updates: [oldest, latest] }), false);
  assert.equal(valid({ updates: [latest, latest] }), false);
  const updates = Array.from({ length: 10 }, (_, n) => update(n));
  assert.equal(valid({ updates, has_more_updates: true }), true);
  assert.equal(valid({ updates }), true);
  assert.equal(valid({ updates: updates.slice(1), has_more_updates: true }), false);
  assert.equal(valid({ updates: [...updates, update(10)] }), false);
  for (const change of [
    { updated_at: earlier }, { updated_at: "2026-11-04T15:00:00.001Z" },
    { updated_at: "2026-11-04T10:00:00.000-05:00" }, { kind: "deleted" },
    { kind: "cancelled" }, { status: "cancelled" }, { status: "cancelled", kind: "changed" },
    { id: "invalid" }, { tenant_id: "private" }, { ends_at: row(1).starts_at }
  ]) assert.equal(valid({ updates: [{ ...update(1), ...change }] }), false);
});

test("overlapping assignments and updates must agree on every shared field", () => {
  const assignments = [row(1)];
  assert.equal(valid({ assignments, updates: [update(1)] }), true);
  for (const change of [
    { title: "Quart du soir" }, { site_label: "Autre site" }, { status: "cancelled", kind: "cancelled" },
    { starts_at: "2026-11-05T14:15:00.000Z" }, { ends_at: "2026-11-05T21:30:00.000Z" }
  ]) assert.equal(valid({ assignments, updates: [{ ...update(1), ...change }] }), false);
});
