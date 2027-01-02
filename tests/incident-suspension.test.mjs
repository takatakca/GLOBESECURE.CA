import test from "node:test";
import assert from "node:assert/strict";
import { onAgentSuspend } from "../lib/agent-visibility.mjs";
import { retireIncident, submitIncident } from "../lib/incident-submit.mjs";
import { prepareIncident } from "../lib/shift-incidents.mjs";

const shiftId = "aaa00000-1111-4000-9000-111111111111";
const attemptId = "bbb00000-1111-4000-9000-111111111111";
const otherShift = "ddd00000-1111-4000-9000-111111111111";
const draft = { shiftId, category: "safety", summary: "Une porte temporairement bloquée." };

function fixture() {
  const controller = new AbortController();
  const body = prepareIncident(draft, null, () => attemptId);
  const pending = { current: { controller, body } };
  const form = { current: { hidden: false } };
  const observed = [];
  controller.signal.addEventListener("abort", () => observed.push([pending.current, form.current.hidden]));
  return { panel: { pending, form }, controller, body, observed };
}

test("retirement hides the form and clears the pending reference before abort, even after a shift change", () => {
  for (const displayed of [shiftId, otherShift, null]) {
    const { panel, body, observed } = fixture();
    assert.equal(retireIncident(panel, displayed), displayed === shiftId ? body : null);
    assert.deepEqual(observed, [[null, true]]);
    assert.equal(retireIncident(panel, shiftId), null);
    assert.equal(observed.length, 1);
  }
  const idle = { pending: { current: null }, form: { current: { hidden: false } } };
  assert.equal(retireIncident(idle, shiftId), null);
  assert.equal(idle.form.current.hidden, true);
});

for (const stage of ["headers", "body"]) {
  test("freezing during " + stage + " retains the same attempt without accepting a late success", async () => {
    const { panel, body, controller } = fixture();
    const doc = Object.assign(new EventTarget(), { hidden: false });
    const win = new EventTarget();
    const retired = [];
    const detach = onAgentSuspend(() => retired.push(retireIncident(panel, shiftId)), { doc, win });
    const entered = Promise.withResolvers();
    const late = Promise.withResolvers();
    const created = { ok: true, shiftId, attemptId, incident: {
      id: "ccc00000-1111-8000-9000-111111111111", created_at: "2028-02-29T10:00:00.123Z"
    } };
    const response = Response.json(created, { status: 201, headers: { "Cache-Control": "private, no-store" } });
    if (stage === "body") response.json = () => { entered.resolve(); return late.promise; };
    const calls = [];
    const timers = new Map();
    const result = submitIncident(body, {
      signal: controller.signal,
      clock: {
        setTimeout(fn) { timers.set(0, fn); return 0; },
        clearTimeout(key) { timers.delete(key); }
      },
      request(_, options) {
        calls.push(options);
        if (stage === "body") return response;
        entered.resolve();
        return late.promise;
      }
    });
    await entered.promise;
    doc.dispatchEvent(new Event("freeze"));
    assert.deepEqual(retired, [body]);
    assert.equal(calls[0].signal.aborted, true);
    assert.equal(await result, "unknown");
    assert.equal(timers.size, 0);
    late.resolve(stage === "body" ? created : response);
    await late.promise;
    assert.equal(await result, "unknown");
    if (stage === "headers") assert.equal(response.bodyUsed, false);
    assert.equal(panel.form.current.hidden, true);
    assert.equal(panel.pending.current, null);
    const retry = prepareIncident(draft, retired[0], () => assert.fail("Unexpected new attempt"));
    assert.deepEqual(retry, JSON.parse(calls[0].body));
    assert.equal(retry.attemptId, attemptId);
    assert.equal(calls.length, 1);
    detach();
    doc.dispatchEvent(new Event("freeze"));
    assert.equal(retired.length, 1);
  });
}
