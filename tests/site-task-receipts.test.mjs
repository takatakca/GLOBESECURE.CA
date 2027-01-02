import test from "node:test";
import assert from "node:assert/strict";
import { matchesTaskReceipt, requestSiteTasks } from "../lib/site-task-transport.mjs";

const assignmentId = "123e4567-e89b-42d3-a456-426614174000";
const taskId = "123e4567-e89b-42d3-a456-426614174001";
const shiftId = "123e4567-e89b-42d3-a456-426614174002";
const draft = { title: "  Portail ", instructions: "Vérifier.\r\nFermer.", dueAt: "2028-02-29T12:00Z" };
const pending = { id: taskId, title: "Portail", instructions: "Vérifier.\nFermer.", status: "pending",
  proof: "", due_at: "2028-02-29T12:00:00.000Z" };
const create = { action: "create", assignmentId, assignmentVersion: "5", ...draft };
const revise = { action: "revise", taskId, version: 1, ...draft };
const acknowledge = { action: "acknowledge", taskId, version: 2, shiftId };
const complete = { ...acknowledge, action: "complete", proof: "  Terminé.\r\nFermé." };
const created = { ...pending, version: 1, assignment_id: assignmentId, assignment_version: "5" };
const revised = { ...pending, version: 2 };
const read = { ...revised, status: "acknowledged", shift_id: shiftId };
const done = { ...read, status: "completed", proof: "Terminé.\nFermé." };

for (const [change, code, task] of [
  [create, 201, created], [revise, 200, revised], [acknowledge, 200, read], [complete, 200, done],
]) {
  test(change.action + " checks the committed values and rejects unrelated or ambiguous receipts", () => {
    const matches = row => matchesTaskReceipt(change, code, { task: row });
    assert.equal(matches(task), true);
    assert.equal(matchesTaskReceipt(change, code === 201 ? 200 : 201, { task }), false);
    for (const body of [null, true, {}, [], { task, error: "" }, { task, ok: false }]) {
      assert.equal(matchesTaskReceipt(change, code, body), false);
    }
    for (const wrong of [{ id: null }, { version: task.version + 1 }, { status: "unknown" },
      { error: "error" }, { proof: "Different" }]) assert.equal(matches({ ...task, ...wrong }), false);
    if (change !== create) assert.equal(matches({ ...task, id: assignmentId }), false);
    if (change === create || change === revise) {
      for (const field of ["title", "instructions", "due_at"]) {
        assert.equal(matches({ ...task, [field]: "Changed" }), false);
      }
    } else assert.equal(matches({ ...task, shift_id: assignmentId }), false);
    if (change === create) {
      assert.equal(matches({ ...task, assignment_id: shiftId }), false);
      assert.equal(matches({ ...task, assignment_version: "6" }), false);
    }
  });
}

test("only expected status codes trigger receipt parsing; refusal bodies remain private", async () => {
  for (const [status, kind] of [[400, "invalid"], [422, "invalid"], [409, "conflict"],
    [401, "denied"], [403, "denied"], [404, "denied"], [503, "uncertain"], [200, "uncertain"]]) {
    let reads = 0;
    const result = await requestSiteTasks("/api/supervision/tasks", create, new AbortController().signal,
      async () => ({ status, json() { reads++; return { task: created }; } }));
    assert.equal(result.kind, kind);
    assert.equal(reads, 0);
  }
});

test("a confirmed creation and a subsequent failed read have independent outcomes", async () => {
  const path = "/api/supervision/tasks";
  const { signal } = new AbortController();
  const calls = [];
  const request = async (_, options) => {
    calls.push(options.method ?? "GET");
    return options.method === "POST" ? { status: 201, json: () => ({ task: created }) } : { status: 503 };
  };
  assert.equal((await requestSiteTasks(path, create, signal, request)).kind, "saved");
  assert.equal((await requestSiteTasks(path, null, signal, request)).kind, "unavailable");
  assert.deepEqual(calls, ["POST", "GET"]);
});
