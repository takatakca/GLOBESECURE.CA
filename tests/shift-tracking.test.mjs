import test from "node:test";
import assert from "node:assert/strict";
import { locateOnce, observePosition, positionTick, previousPositionTick } from "../lib/shift-tracking.mjs";

const point = { latitude: 0.25, longitude: -0.5, accuracy: 8 };
const reading = { coords: { ...point, altitude: 20, heading: 70 }, timestamp: 123 };
const late = { get coords() { assert.fail("Late coordinates must not be read"); } };

function fakeGPS() {
  function register(success, failure, options) {
    Object.assign(this, { success, failure, options });
    return 0;
  }
  return {
    cleared: [],
    getCurrentPosition: register,
    watchPosition: register,
    clearWatch(id) { this.cleared.push(id); }
  };
}

test("one fix returns only approved coordinates and reports unavailable GPS in French", async () => {
  const gps = fakeGPS();
  const fix = locateOnce(gps);
  assert.deepEqual(gps.options, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
  gps.success(reading);
  assert.deepEqual(await fix, point);
  await assert.rejects(locateOnce(null), /non prise en charge/);
  await assert.rejects(locateOnce({ getCurrentPosition() { throw new Error(); } }), /indisponible/);
  const denied = locateOnce(gps);
  gps.failure({ code: 1 });
  await assert.rejects(denied, /refusée/);
  const invalid = locateOnce(gps);
  gps.success({ coords: { ...point, accuracy: -1 } });
  await assert.rejects(invalid, /indisponible/);
});

test("abort cancels a pending fix and prevents a new one", async () => {
  const gps = fakeGPS();
  const controller = new AbortController();
  const fix = locateOnce(gps, controller.signal);
  controller.abort();
  await assert.rejects(fix, { name: "AbortError" });
  gps.success(late);
  gps.failure({ code: 3 });
  const untouched = fakeGPS();
  await assert.rejects(locateOnce(untouched, controller.signal), { name: "AbortError" });
  assert.equal(untouched.success, undefined);
});

test("a START without a receipt still guards the next manual resume, including tick zero", () => {
  const attempt = { shiftId: null, at: positionTick(() => 0) };
  assert.equal(previousPositionTick(attempt, "first"), 0);
  const confirmed = { ...attempt, shiftId: "first" };
  assert.equal(previousPositionTick(confirmed, "first"), 0);
  assert.equal(previousPositionTick(confirmed, "second"), null);
  assert.equal(previousPositionTick(null, "first"), null);
  for (const previous of [NaN, Infinity, -1, "0", 10.01]) {
    assert.throws(() => positionTick(() => 10, previous), /Horloge/);
  }
});

test("one fix requires a usable elapsed clock before permission and before reading coordinates", async () => {
  for (const bad of [NaN, Infinity, -1, new Error("private clock error")]) {
    const gps = fakeGPS();
    let tick = bad;
    const clock = {
      performance: { now() { if (tick instanceof Error) throw tick; return tick; } },
      setTimeout: () => 0, clearTimeout: id => assert.equal(id, 0)
    };
    await assert.rejects(locateOnce(gps, undefined, clock), /Horloge/);
    assert.equal(gps.success, undefined);
    tick = 100;
    const request = locateOnce(gps, undefined, clock);
    tick = bad;
    gps.success(late);
    await assert.rejects(request, /Horloge/);
  }
});

test("watch respects the previous send, the minute boundary and a pending send", async () => {
  const gps = fakeGPS();
  const pending = Promise.withResolvers();
  const sent = [];
  let time = 59999;
  const stop = observePosition({
    geolocation: gps, lastSentAt: 0, now: () => time, onFailure: assert.fail,
    send(p) { sent.push(p); return pending.promise; }
  });
  assert.deepEqual(gps.options, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  await gps.success(reading);
  assert.equal(sent.length, 0);
  time = 60000;
  const first = gps.success(reading);
  time = 120000;
  await gps.success(reading);
  assert.deepEqual(sent, [point]);
  pending.resolve();
  await first;
  await gps.success(reading);
  time = 179999;
  await gps.success(reading);
  assert.deepEqual(sent, [point, point]);
  stop();
});

test("disposal cancels watch zero and the request immediately, ignoring late callbacks", async () => {
  const gps = fakeGPS();
  const pending = Promise.withResolvers();
  const errors = [];
  let signal;
  const stop = observePosition({
    geolocation: gps, onFailure: error => errors.push(error),
    send(_, current) { signal = current; return pending.promise; }
  });
  const first = gps.success(reading);
  assert.equal(signal.aborted, false);
  stop();
  stop();
  assert.equal(signal.aborted, true);
  assert.deepEqual(gps.cleared, [0]);
  pending.reject(new Error("late rejection"));
  await first;
  await gps.success(late);
  gps.failure({ code: 1 });
  assert.deepEqual(errors, []);
});

test("a failed send or permission denial stops observation and reports once", async () => {
  for (const denied of [false, true]) {
    const gps = fakeGPS();
    const errors = [];
    const stop = observePosition({
      geolocation: gps, onFailure: error => errors.push(error),
      async send() { throw new Error("Transmission refusée"); }
    });
    if (denied) gps.failure({ code: 1 });
    else await gps.success(reading);
    gps.failure({ code: 3 });
    await gps.success(late);
    stop();
    assert.deepEqual(gps.cleared, [0]);
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, denied ? /Autorisation/ : /Transmission/);
  }
});

test("missing, throwing and synchronously failing watches are safe to dispose", () => {
  const early = fakeGPS();
  early.watchPosition = (_, fail) => { fail({ code: 3 }); return 0; };
  const broken = { ...fakeGPS(), watchPosition() { throw new Error(); } };
  for (const geolocation of [undefined, broken, early]) {
    const errors = [];
    const stop = observePosition({ geolocation, send: assert.fail, onFailure: e => errors.push(e) });
    stop();
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /non prise en charge|indisponible|dépassé/);
  }
  assert.deepEqual(early.cleared, [0]);
});

test("a throwing clearWatch cannot reactivate tracking", async () => {
  const gps = fakeGPS();
  gps.clearWatch = () => { throw new Error(); };
  const stop = observePosition({ geolocation: gps, send: assert.fail, onFailure: assert.fail });
  stop();
  await gps.success(late);
  gps.failure({ code: 1 });
});

test("one fix has a 12 second deadline including permission and releases timer zero and the abort listener", async () => {
  const { getEventListeners } = await import("node:events");
  for (const outcome of ["success", "denied", "cancelled", "permission timeout", "late fix"]) {
    const gps = fakeGPS();
    const controller = new AbortController();
    const { signal } = controller;
    let now = 43210;
    const timers = new Map();
    const delays = [];
    const clock = {
      performance: { now: () => now },
      setTimeout(fn, ms) {
        const id = delays.length;
        timers.set(id, fn);
        delays.push(ms);
        return id;
      },
      clearTimeout(id) { timers.delete(id); }
    };
    const fix = locateOnce(gps, signal, clock);
    assert.deepEqual(delays, [12000]);
    const queued = timers.get(0);
    assert.equal(getEventListeners(signal, "abort").length, 1);
    now += 11999;
    if (outcome === "success") {
      gps.success(reading);
      assert.deepEqual(await fix, point);
    } else if (outcome === "denied") {
      gps.failure({ code: 1 });
      await assert.rejects(fix, /refusée/);
    } else if (outcome === "cancelled") {
      controller.abort();
      await assert.rejects(fix, { name: "AbortError" });
    } else {
      now++;
      if (outcome === "late fix") gps.success(late);
      else queued();
      await assert.rejects(fix, /dépassé/);
    }
    assert.equal(timers.size, 0);
    assert.equal(getEventListeners(signal, "abort").length, 0);
    queued();
    gps.success(late);
    gps.failure({ code: 1 });
  }
});

test("a tab hidden while permission is pending discards a fix before the visibility event", async () => {
  const gps = fakeGPS();
  let visible = true;
  const fix = locateOnce(gps, undefined, globalThis, () => visible);
  visible = false;
  gps.success(late);
  await assert.rejects(fix, /suspendu/);
  const hidden = fakeGPS();
  await assert.rejects(locateOnce(hidden, undefined, globalThis, () => false), /suspendu/);
  assert.equal(hidden.success, undefined);
});

test("hidden pages suspend tracking once before starting a watch or reading a queued fix", async () => {
  for (const initiallyVisible of [false, true]) {
    const gps = fakeGPS();
    let visible = initiallyVisible;
    const errors = [], sent = [];
    const stop = observePosition({
      geolocation: gps, isVisible: () => visible,
      send: value => sent.push(value), onFailure: error => errors.push(error)
    });
    if (initiallyVisible) {
      visible = false;
      await gps.success(late);
      assert.deepEqual(gps.cleared, [0]);
      visible = true;
      await gps.success(late);
      gps.failure({ code: 1 });
    } else {
      assert.equal(gps.success, undefined);
    }
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /suspendu/i);
    assert.deepEqual(sent, []);
    stop();
    assert.deepEqual(gps.cleared, initiallyVisible ? [0] : []);
  }
});
