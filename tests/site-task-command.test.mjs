import test from "node:test";
import assert from "node:assert/strict";
import { readServiceCommand } from "../lib/service-command.mjs";
import { parseSiteTask } from "../lib/site-tasks.mjs";

const taskId = "67d76da6-b627-4148-b4b8-550376313448";
const shiftId = "810a2225-5a04-465a-95e8-dbe5d7698454";
const draft = {
  title: "Entrée du site", instructions: 'Lire le panneau {"action":"fermer"} puis vérifier la clé 🔑.',
  dueAt: "2027-05-12T16:30:00.000Z"
};
const create = { action: "create", assignmentId: taskId, assignmentVersion: "0", ...draft };
const revise = { action: "revise", taskId, version: 4, expectedStatus: "acknowledged", ...draft };
const acknowledge = { action: "acknowledge", taskId, version: 5, shiftId };
const complete = { ...acknowledge, action: "complete", proof: 'Vérifié.\nPanneau "sortie" à droite.' };

function read(body, type = "application/json") {
  return readServiceCommand(new Request("https://fixture.invalid/", {
    method: "POST", headers: { "Content-Type": type }, body
  }));
}

for (const command of [create, revise, acknowledge, complete]) {
  test(command.action + " accepts quoted instructions but no repeated task field, including aliases", async () => {
    const role = command === create || command === revise ? "globesecure_supervisor" : "globesecure_agent";
    const json = JSON.stringify(command);
    const parsed = await read(json, 'application/json; charset="UTF-8"');
    assert.deepEqual(parseSiteTask(parsed, role), command);
    for (const key of Object.keys(command)) {
      const escaped = "\\u" + key.charCodeAt(0).toString(16).padStart(4, "0") + key.slice(1);
      for (const name of [key, escaped]) {
        const repeated = '{"' + name + '":' + JSON.stringify(command[key]) + "," + json.slice(1);
        assert.deepEqual(JSON.parse(repeated), command);
        await assert.rejects(read(repeated), { status: 400 });
      }
    }
  });
}

test("task commands keep a 12,000 byte UTF-8 limit before trimming or parsing", async () => {
  const encoded = new TextEncoder().encode(JSON.stringify(complete));
  const body = new Uint8Array(12001).fill(32);
  body.set(encoded);
  assert.deepEqual(await read(body.subarray(0, 12000)), complete);
  await assert.rejects(read(body), { status: 413 });
  await assert.rejects(read(Uint8Array.of(123, 34, 255, 34, 58, 49, 125)), { status: 400 });
  for (const type of ["text/plain", "application/json; charset=latin1", "application/json, application/json"]) {
    await assert.rejects(read(encoded, type), { status: 415 });
  }
});
