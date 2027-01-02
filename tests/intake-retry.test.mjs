import test from "node:test";
import assert from "node:assert/strict";
import { retryPause, watchRetry } from "../lib/intake-retry.mjs";

function observe(seconds) {
  const timers = new Map();
  const messages = [];
  const doc = new EventTarget();
  const win = new EventTarget();
  const time = { local: 1_700_000_000_050, elapsed: 0, ready: 0 };
  let next = 0;
  const clock = {
    now: () => time.local,
    performance: { now: () => time.elapsed },
    setTimeout(fn, ms) { timers.set(next, { fn, ms }); return next++; },
    clearTimeout(key) { timers.delete(key); }
  };
  const pause = retryPause(seconds, clock);
  const stop = watchRetry(pause, hint => messages.push(hint), () => { time.ready++; }, { doc, win, clock });
  function timer() {
    assert.equal(timers.size, 1);
    return timers.values().next().value;
  }
  return { time, pause, win, doc, messages, stop, timers, timer };
}

test("clock changes update the visible local hint without releasing the form early", () => {
  const { time, pause, win, messages, timer, timers } = observe(60);
  assert.deepEqual(messages, []);
  assert.equal(timer().ms, 30000);
  time.local += 3600000;
  win.dispatchEvent(new Event("focus"));
  assert.equal(messages.length, 1);
  assert.notEqual(messages[0], pause.message);
  assert.equal(pause.remaining(), 60000);
  time.local -= 3600000;
  time.elapsed += 59999.5;
  time.local += 59999;
  win.dispatchEvent(new Event("pageshow"));
  assert.equal(messages.at(-1), pause.message);
  assert.equal(timer().ms, 1);
  assert.equal(time.ready, 0);
  time.elapsed += 0.5;
  timer().fn();
  assert.equal(time.ready, 1);
  assert.equal(timers.size, 0);
});

test("a hidden page stops ticking and checks elapsed time again on resume", () => {
  const { time, doc, win, timer, timers } = observe(5);
  const late = timer().fn;
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(timers.size, 0);
  time.elapsed = 4999;
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(timer().ms, 1);
  time.elapsed = 5000;
  doc.dispatchEvent(new Event("resume"));
  late();
  win.dispatchEvent(new Event("pageshow"));
  assert.equal(timers.size, 0);
  assert.equal(time.ready, 1);
});

test("unmount retires both the timer and the page callbacks", () => {
  const { time, doc, win, messages, stop, timer, timers } = observe(10);
  const late = timer().fn;
  stop();
  time.local += 3600000;
  win.dispatchEvent(new Event("focus"));
  assert.deepEqual(messages, []);
  time.elapsed = 50000;
  late();
  doc.dispatchEvent(new Event("visibilitychange"));
  win.dispatchEvent(new Event("pageshow"));
  assert.equal(time.ready, 0);
  assert.equal(timers.size, 0);
});
