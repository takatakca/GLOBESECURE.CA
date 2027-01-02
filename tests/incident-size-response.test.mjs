import test from "node:test";
import assert from "node:assert/strict";
import { submitIncident } from "../lib/incident-submit.mjs";

const draft = {
  shiftId: "aaa00000-1111-4000-9000-111111111111", attemptId: "bbb00000-1111-4000-9000-111111111111",
  category: "safety", summary: "Une porte temporairement bloquée."
};
const legacy = { error: "Demande trop volumineuse." };
const refusal = { code: "INCIDENT_PAYLOAD_TOO_LARGE", limit: 12000, error: "Request too large." };
const reply = data => Response.json(data, { status: 413 });

async function check(response, expected) {
  const calls = [], receipts = [];
  const result = await submitIncident(draft, {
    request(url, options) { calls.push([url, options.method]); return response; },
    onReceipt(value) { receipts.push(value); }
  });
  assert.equal(result, expected);
  assert.deepEqual(calls, [["/api/agent/incidents", "POST"]]);
  assert.deepEqual(receipts, []);
}

test("a direct 413 identifies the limit independently of language and retains the exact legacy reply", async () => {
  for (const value of [legacy, refusal, { ...refusal, error: "El informe es demasiado grande." }]) {
    await check(reply(value), "tooLarge");
  }
});

test("a 413 with ambiguous fields cannot confirm a size refusal", async () => {
  for (const patch of [
    { code: "OTHER" }, { code: undefined }, { limit: undefined }, { limit: "12000" }, { limit: 12001 },
    { error: undefined }, { error: "" }, { error: " \t " }, { error: [refusal.error] }, { ok: true },
    { error: legacy.error, code: "OTHER" }, { error: legacy.error, limit: 11999 }
  ]) await check(reply({ ...refusal, ...patch }), "unknown");
  await check(reply({ error: legacy.error + " " }), "unknown");
  await check(reply({ ...legacy, limit: 12000 }), "unknown");
  await check(Response.json(refusal, { status: 400 }), "unknown");
});

test("redirected and partial size refusals remain unread", async () => {
  for (const body of [legacy, refusal]) {
    for (const range of [null, "", "bytes 0-19/100"]) {
      const response = reply(body);
      if (range === null) Object.defineProperty(response, "redirected", { value: true });
      else response.headers.set("Content-Range", range);
      await check(response, "unknown");
      assert.equal(response.bodyUsed, false);
    }
  }
});
