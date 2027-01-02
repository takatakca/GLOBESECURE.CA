import test from "node:test";
import assert from "node:assert/strict";
import { requestAgentProgress } from "../lib/site-task-transport.mjs";

const taskId = "123e4567-e89b-42d3-a456-426614174001";
const shiftId = "123e4567-e89b-42d3-a456-426614174002";
const otherId = "123e4567-e89b-42d3-a456-426614174003";
const acknowledge = { action: "acknowledge", taskId, version: 2, shiftId };
const complete = { ...acknowledge, action: "complete", proof: "  Terminé.\r\nFermé. " };
const instructions = {
  id: taskId, version: 2, shift_id: shiftId, title: "Portail", instructions: "Vérifier.\nFermer.",
  due_at: "2028-02-29T15:00:00.000Z", proof: ""
};
const pending = {
  ...instructions, assignment_id: otherId, assignment_title: "Quart de jour", site_label: "Entrée nord",
  starts_at: "2028-02-29T12:00:00.000Z", ends_at: "2028-02-29T18:00:00.000Z",
  shift_started_at: "2028-02-29T12:01:00.123Z", can_act: true, overdue: false, status: "pending"
};
const read = { ...instructions, status: "acknowledged" };
const done = { ...instructions, status: "completed", proof: "Terminé.\nFermé." };
const reply = task => Response.json({ task }, { headers: { "Cache-Control": "private, no-store" } });
const clock = { setTimeout() { return 0; }, clearTimeout() {} };

for (const [change, displayed, receipt] of [
  [acknowledge, pending, read], [complete, { ...pending, status: "acknowledged" }, done]
]) {
  test(change.action + " requires a single eligible task on the authorized page before sending", async () => {
    let calls = 0;
    const run = tasks => requestAgentProgress(change, tasks, new AbortController().signal,
      () => { calls++; return reply(receipt); }, clock);
    const invalid = { kind: "invalid" };
    assert.deepEqual(await run([]), invalid);
    assert.deepEqual(await run([displayed, { ...displayed }]), invalid);
    for (const patch of [
      { id: otherId }, { version: 3 }, { shift_id: otherId }, { shift_id: null },
      { shift_started_at: null }, { shift_started_at: "2028-02-30T12:00:00.000Z" }, { can_act: false },
      { status: change === acknowledge ? "acknowledged" : "pending" }, { status: "completed" },
      { title: " Portail" }, { instructions: "Vérifier.\r\nFermer." }, { instructions: " " },
      { due_at: "2028-02-29T15:00:00Z" }, { due_at: "2028-02-29T15:00:00.000+00:00" }
    ]) assert.deepEqual(await run([{ ...displayed, ...patch }]), invalid, Object.keys(patch)[0]);
    assert.equal(calls, 0);
  });

  test(change.action + " posts only the normalized command and compares all displayed instructions", async () => {
    for (const patch of [null, { title: "Portail sud" }, { instructions: "Vérifier le portail." },
      { due_at: "2028-02-29T15:00:00.001Z" }, { proof: "Autre observation" }]) {
      const calls = [];
      const result = await requestAgentProgress(change, [{ ...displayed, id: otherId }, displayed],
        new AbortController().signal, (url, options) => {
          calls.push({ url, method: options.method, body: JSON.parse(options.body) });
          return reply({ ...receipt, ...patch });
        }, clock);
      assert.deepEqual(result, { kind: patch ? "uncertain" : "saved" });
      assert.deepEqual(calls, [{ url: "/api/agent/tasks", method: "POST",
        body: change === complete ? { ...change, proof: done.proof } : acknowledge }]);
    }
  });
}

test("edits during transport cannot change the task or proof against which a receipt is verified", async () => {
  for (const altered of [null, { title: "Portail sud" }, { proof: "Autre observation" }]) {
    const input = { ...complete };
    const task = { ...pending, status: "acknowledged" };
    let calls = 0;
    const result = await requestAgentProgress(input, [task], new AbortController().signal, () => {
      calls++;
      task.title = "Portail sud";
      input.proof = "Autre observation";
      return reply({ ...done, ...altered });
    }, clock);
    assert.deepEqual(result, { kind: altered ? "uncertain" : "saved" });
    assert.equal(calls, 1);
  }
});
