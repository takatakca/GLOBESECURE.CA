import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { watchPlanningHistory } from "../lib/planning-access.mjs";

function fixture() {
  const win = new EventTarget();
  return {
    win,
    emit(type, persisted) {
      win.dispatchEvent(Object.assign(new Event(type), { persisted }));
    },
    listeners(count) {
      for (const type of ["pagehide", "pageshow"]) {
        assert.equal(getEventListeners(win, type).length, count, type);
      }
    }
  };
}

test("every departure and each persisted restoration withdraws the panel synchronously", () => {
  const { win, emit, listeners } = fixture();
  let calls = 0;
  const stop = watchPlanningHistory(() => { calls++; }, win);
  listeners(1);
  assert.equal(calls, 0);
  for (const persisted of [undefined, false, true]) {
    const before = calls;
    emit("pagehide", persisted);
    assert.equal(calls, before + 1);
  }
  emit("pageshow", true);
  assert.equal(calls, 4);
  emit("pageshow", true);
  assert.equal(calls, 5);
  stop();
  listeners(0);
});

test("ordinary tab switches and initial page display leave planning in place", () => {
  const { win, emit } = fixture();
  let calls = 0;
  const stop = watchPlanningHistory(() => { calls++; }, win);
  for (const persisted of [undefined, false, 1, "true"]) emit("pageshow", persisted);
  emit("blur");
  win.hidden = true;
  emit("visibilitychange");
  win.hidden = false;
  emit("visibilitychange");
  emit("focus");
  assert.equal(calls, 0);
  stop();
});

test("cleanup and remount leave only the current withdrawal callback registered", () => {
  const { win, emit, listeners } = fixture();
  const calls = [];
  const detach = watchPlanningHistory(() => calls.push("old"), win);
  detach();
  listeners(0);
  emit("pagehide", true);
  emit("pageshow", true);
  assert.deepEqual(calls, []);
  const stop = watchPlanningHistory(() => calls.push("current"), win);
  detach();
  listeners(1);
  emit("pagehide", false);
  assert.deepEqual(calls, ["current"]);
  emit("pageshow", true);
  assert.deepEqual(calls, ["current", "current"]);
  stop();
  listeners(0);
});
