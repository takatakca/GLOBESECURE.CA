import test from "node:test";
import assert from "node:assert/strict";
import { observePosition } from "../lib/shift-tracking.mjs";

const point = { latitude: 0.25, longitude: -0.5, accuracy: 8 };

function tab(start) {
  const state = { time: start, lastSentAt: null, reads: 0, attempts: [], errors: [] };
  const reading = {
    timestamp: 123456789,
    get coords() { state.reads++; return point; }
  };
  function attach(send = async () => {}) {
    const gps = {
      cleared: [],
      watchPosition(success, failure) {
        this.fix = () => success(reading);
        this.failure = failure;
        return 0;
      },
      clearWatch(id) { this.cleared.push(id); }
    };
    const stop = observePosition({
      geolocation: gps, lastSentAt: state.lastSentAt,
      now() {
        if (state.time instanceof Error) throw state.time;
        return state.time;
      },
      send(value, signal, at) {
        state.lastSentAt = at;
        state.attempts.push({ value, signal, at });
        return send();
      },
      onFailure(error) { state.errors.push(error); }
    });
    return { ...gps, stop };
  }
  return { state, attach };
}

test("reattaching in the same tab keeps the precise send time across a pause or rejected send", async () => {
  for (const start of [0, 101.375]) {
    for (const failed of [false, true]) {
      const { state, attach } = tab(start);
      const first = attach(async () => { if (failed) throw new Error("simulated failure"); });
      await first.fix();
      assert.equal(state.lastSentAt, start);
      assert.deepEqual(state.attempts[0].value, point);
      assert.equal(state.errors.length, failed ? 1 : 0);
      if (!failed) first.stop();
      assert.equal(state.attempts[0].signal.aborted, true);
      assert.deepEqual(first.cleared, [0]);
      state.time = start + 59_999.875;
      const resumed = attach();
      await first.fix();
      await resumed.fix();
      assert.equal(state.reads, 1);
      assert.equal(state.attempts.length, 1);
      state.time = start + 60_000;
      await resumed.fix();
      assert.deepEqual(state.attempts.map(entry => entry.at), [start, start + 60_000]);
      assert.equal(state.attempts[1].signal.aborted, false);
      assert.equal(state.errors.length, failed ? 1 : 0);
      resumed.stop();
    }
  }
});

test("a first fix respects the interval after a previous observation at zero", async () => {
  const { state, attach } = tab(0);
  state.lastSentAt = 0;
  const watch = attach();
  await watch.fix();
  state.time = 59_999.99;
  await watch.fix();
  assert.equal(state.reads, 0);
  state.time = 60_000;
  await watch.fix();
  assert.equal(state.lastSentAt, 60_000);
  assert.equal(state.attempts.length, 1);
  assert.deepEqual(state.errors, []);
  watch.stop();
});

test("an unusable clock stops observation once before accessing coordinates", async () => {
  for (const bad of [NaN, Infinity, -Infinity, -1, new Error("clock unavailable")]) {
    const { state, attach } = tab(100);
    const watch = attach();
    state.time = bad;
    await watch.fix();
    assert.equal(state.errors.length, 1);
    assert.deepEqual(watch.cleared, [0]);
    state.time = 90_000;
    await watch.fix();
    watch.failure({ code: 3 });
    watch.stop();
    assert.equal(state.reads, 0);
    assert.deepEqual(state.attempts, []);
    assert.equal(state.errors.length, 1);
    assert.deepEqual(watch.cleared, [0]);
  }
});

test("a backward tick stops tracking even if the preceding fix was throttled", async () => {
  for (const previous of [100, 0]) {
    const { state, attach } = tab(100);
    state.lastSentAt = previous;
    const watch = attach();
    if (previous === 0) await watch.fix();
    state.time = 99.875;
    await watch.fix();
    assert.equal(state.reads, 0);
    assert.equal(state.attempts.length, 0);
    assert.equal(state.errors.length, 1);
    assert.deepEqual(watch.cleared, [0]);
  }
});
