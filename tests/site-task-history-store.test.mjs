import test from "node:test";
import assert from "node:assert/strict";
import { olderTaskEvents, TaskError } from "../lib/site-task-store.mjs";

const query = {
  taskId: "ac29e63d-f7b4-4627-83c2-000000000001",
  before: "1.complete", status: "completed", version: 1
};
const created = {
  action: "create", version: 1, title: "Accueil", instructions: "Vérifier le portail.",
  actor_sub: "supervisor", proof: "", due_at: "2027-06-01T16:00:00.123456Z",
  created_at: "2027-06-01T14:00:00.123456Z"
};
const read = { ...created, action: "acknowledge", actor_sub: "agent" };
const anchor = { ...read, action: "complete", proof: "Note de fin" };
const row = { current_version: 1, current_status: "completed", agent: "agent", anchor, events: [read, created] };

async function load(result) {
  const pool = { async query(_, params) {
    assert.deepEqual(params, ["tenant", query.taskId, 1, "complete"]);
    return { rows: result ? [result] : [] };
  } };
  return olderTaskEvents(pool, { tenant: "tenant" }, "globesecure_supervisor", query);
}

test("the history boundary and the assigned subject stay out of the page envelope", async () => {
  assert.deepEqual(await load(row), { ...query, events: [created, read], has_more: false });
});

test("an inconsistent history is withheld, distinct from an absent task or stale version", async () => {
  for (const [result, status] of [
    [null, 404], [{ ...row, current_version: 2 }, 409], [{ ...row, events: null }, 409],
    [{ ...row, agent: "other" }, 503],
    [{ ...row, anchor: { ...anchor, due_at: "2027-06-01T16:00:00.123455Z" } }, 503],
    [{ ...row, events: [read, { ...created, title: "Autre titre" }] }, 503],
  ]) {
    await assert.rejects(load(result), error => error instanceof TaskError && error.status === status);
  }
});
