import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { watchVisibleRead } from "../lib/visible-read.mjs";

function fixture(hidden = false) {
  const doc = Object.assign(new EventTarget(), { hidden });
  const win = new EventTarget();
  const calls = [], snapshots = [];
  const dispose = watchVisibleRead(signal => {
    const deferred = Promise.withResolvers();
    calls.push({ signal, ...deferred });
    return deferred.promise;
  }, result => snapshots.push(result), { doc, win });
  return {
    calls, snapshots, dispose,
    hide(value) { doc.hidden = value; doc.dispatchEvent(new Event("visibilitychange")); },
    leave() { win.dispatchEvent(new Event("pagehide")); },
    restore(persisted) { win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted })); }
  };
}

test("only a visible tab reads, and departure retires a finished snapshot synchronously", async () => {
  const f = fixture(true);
  await settle();
  assert.equal(f.calls.length, 0);
  f.hide(false);
  f.restore(false);
  await settle();
  assert.equal(f.calls.length, 1);
  const first = f.calls[0];
  first.resolve({ page: "initial" });
  await settle();
  assert.equal(f.snapshots[0].value.page, "initial");
  assert.equal(f.snapshots[0].signal.aborted, false);
  f.hide(true);
  assert.equal(f.snapshots[0].signal.aborted, true);
  assert.equal(f.snapshots.at(-1), null);
  f.leave();
  f.hide(false);
  await settle();
  assert.equal(f.calls.length, 1);
  f.restore(true);
  f.hide(false);
  await settle();
  assert.equal(f.calls.length, 2);
  f.calls[1].resolve({ error: "access refused" });
  await settle();
  assert.deepEqual(f.snapshots.map(s => s?.value ?? null), [{ page: "initial" }, null, { error: "access refused" }]);
  f.dispose();
  assert.equal(f.calls[1].signal.aborted, true);
});

test("a cached restore without pagehide supersedes the old read and ignores late results", async () => {
  const f = fixture();
  await settle();
  f.restore(true);
  assert.equal(f.calls[0].signal.aborted, true);
  await settle();
  f.calls[1].resolve("fresh");
  await settle();
  f.calls[0].resolve("retired");
  await settle();
  assert.deepEqual(f.snapshots.map(s => s?.value ?? null), [null, "fresh"]);
  f.dispose();
  f.hide(true);
  f.hide(false);
  f.restore(true);
  await settle();
  assert.equal(f.calls.length, 2);
});

test("closing before the first read or during a pending read cannot publish a page", async () => {
  const early = fixture();
  early.dispose();
  await settle();
  assert.deepEqual(early.calls, []);
  const f = fixture();
  await settle();
  f.dispose();
  assert.equal(f.calls[0].signal.aborted, true);
  f.calls[0].reject(new Error("retired"));
  await settle();
  assert.deepEqual(f.snapshots, []);
});
