import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { onPatrolSuspend } from "../lib/patrol-suspension.mjs";
import { patrolExchange } from "../lib/patrol-exchange.mjs";

function page(hidden = false) {
  const doc = Object.assign(new EventTarget(), { hidden });
  const win = new EventTarget();
  return {
    doc, win,
    show(persisted) { win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted })); },
    leave() { win.dispatchEvent(new Event("pagehide")); },
    visibility(value) { doc.hidden = value; doc.dispatchEvent(new Event("visibilitychange")); },
    checkCleanup() {
      for (const key of ["pageshow", "pagehide"]) assert.equal(getEventListeners(win, key).length, 0);
      assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
    }
  };
}

test("an ordinary pageshow keeps the scope, hidden mount and a restored snapshot invalidate it", () => {
  const browser = page(true);
  let count = 0;
  const detach = onPatrolSuspend(() => count++, browser);
  assert.equal(count, 1);
  browser.visibility(false);
  browser.show(false);
  assert.equal(count, 1);
  browser.show(true);
  assert.equal(count, 2);
  detach();
  browser.leave();
  browser.visibility(true);
  browser.show(true);
  assert.equal(count, 2);
  browser.checkCleanup();
});

test("departures abort a pending history body, even with no matching pagehide, and never replay", async () => {
  for (const event of ["hide", "leave", "restore"]) {
    const browser = page();
    const owner = new AbortController();
    const detach = onPatrolSuspend(() => owner.abort(), browser);
    const started = Promise.withResolvers();
    const body = Promise.withResolvers();
    let calls = 0;
    const result = patrolExchange("history", { shiftId: null, after: null }, {
      signal: owner.signal,
      request(_url, { signal }) {
        calls++;
        return Object.assign(Response.json({}), {
          json() { started.resolve(signal); return body.promise; }
        });
      }
    });
    const transport = await started.promise;
    if (event === "hide") browser.visibility(true);
    if (event === "leave") browser.leave();
    if (event === "restore") browser.show(true);
    assert.equal(transport.aborted, true);
    assert.equal(await result, null);
    browser.visibility(false);
    browser.show(true);
    body.resolve({ visits: [] });
    await Promise.resolve();
    assert.equal(calls, 1);
    detach();
    browser.checkCleanup();
  }
});
