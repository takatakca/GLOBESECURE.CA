import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readIncidentJournal } from "../lib/incident-exchange.mjs";
import { onIncidentSuspend } from "../lib/incident-visibility.mjs";

const shiftId = "7457c0c4-ccf4-4736-ba32-4d740da963c2";
const after = "88b5ce73-d5d6-4b05-ac0a-854d124b0119";
const page = { shiftId, after, incidents: [], next_after: null };
const gone = { shiftId, after, code: "INCIDENT_SHIFT_CHANGED" };
const missing = { shiftId, after, code: "INCIDENT_PAGE_MISSING" };

test("only scoped journal JSON can display a page or interrupt the current shift", async () => {
  const calls = [];
  for (const [reply, expected] of [
    [Response.json(page), page],
    [Response.json(gone, { status: 409 }), "shift"],
    [Response.json(missing, { status: 404 }), "missing"],
    [Response.json({ ...gone, shiftId: after }, { status: 409 }), "unknown"],
    [Response.json({ ...missing, after: null }, { status: 404 }), "unknown"],
    [Response.json({ ...page, after: null }), "unknown"],
    [Response.json(page, { status: 206 }), "unknown"],
    [Response.json(page, { headers: { "Content-Range": "bytes 0-20/50" } }), "unknown"],
    [Object.defineProperty(Response.json(page), "redirected", { value: true }), "unknown"],
    [new Response(JSON.stringify(page)), "unknown"]
  ]) {
    const before = calls.length;
    const value = await readIncidentJournal(shiftId, [after], {
      request(url, init) {
        calls.push({ url, init });
        return reply;
      }
    });
    assert.deepEqual(value, expected);
    assert.equal(calls.length, before + 1);
    const { url, init } = calls.at(-1);
    assert.equal(url, "/api/agent/incidents?shiftId=" + shiftId + "&after=" + after);
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.equal(init.mode, "same-origin");
    assert.equal(init.body, undefined);
  }
  const before = calls.length;
  await readIncidentJournal(shiftId, [after, after], { request() { calls.push(null); } });
  assert.equal(calls.length, before);
});

test("a deadline, departure, hidden tab or cached restore interrupts even a stalled body", async () => {
  for (const action of ["timeout", "hidden", "leave", "restore"]) {
    const doc = Object.assign(new EventTarget(), { hidden: false });
    const win = new EventTarget();
    const owner = new AbortController();
    const detach = onIncidentSuspend(() => owner.abort(), { doc, win });
    const started = Promise.withResolvers(), late = Promise.withResolvers();
    let deadline, calls = 0;
    const result = readIncidentJournal(shiftId, [after], {
      clock: {
        setTimeout(fn, ms) { assert.equal(ms, 15000); deadline = fn; return 0; },
        clearTimeout(id) { assert.equal(id, 0); deadline = null; }
      },
      signal: owner.signal,
      request(_url, { signal }) {
        calls++;
        return Object.assign(Response.json(page), { json() { started.resolve(signal); return late.promise; } });
      }
    });
    const signal = await started.promise;
    win.dispatchEvent(new Event("pageshow"));
    assert.equal(signal.aborted, false);
    if (action === "timeout") deadline();
    if (action === "hidden") { doc.hidden = true; doc.dispatchEvent(new Event("visibilitychange")); }
    if (action === "leave") win.dispatchEvent(new Event("pagehide"));
    if (action === "restore") win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    assert.equal(signal.aborted, true);
    assert.equal(await result, "unknown");
    assert.equal(deadline, null);
    late.resolve(page);
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    assert.equal(calls, 1);
    detach();
    assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
    for (const name of ["pagehide", "pageshow"]) assert.equal(getEventListeners(win, name).length, 0);
  }
});
