import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { startPatrolCamera } from "../lib/patrol-camera.mjs";

const code = "a".repeat(32);
const url = "https://globesecure.ca/?code=" + code;
const denied = () => { throw new Error("private-device-detail"); };

function camera() {
  const tracks = [0, 1].map(() => Object.assign(new EventTarget(), {
    stops: 0, stop() { this.stops++; }
  }));
  const stream = { getTracks: () => tracks };
  const video = { readyState: 2, srcObject: null, play() {} };
  const state = {
    video, stream, tracks, codes: [], errors: [], frames: new Map(), detect: () => [],
    now: 12345, timers: new Map(), delays: []
  };
  const browser = {
    performance: { now: () => state.now },
    setTimeout(fn, ms) {
      const id = state.delays.length;
      state.delays.push(ms);
      state.timers.set(id, fn);
      return id;
    },
    clearTimeout(id) { state.timers.delete(id); },
    BarcodeDetector: class {
      constructor(options) { state.options = options; }
      detect(input) { return state.detect(input); }
    },
    navigator: { mediaDevices: { getUserMedia(options) { state.request = options; return stream; } } },
    requestAnimationFrame(scan) { state.frames.set(0, scan); return 0; },
    cancelAnimationFrame(id) { state.frames.delete(id); }
  };
  state.browser = browser;
  state.start = () => startPatrolCamera({
    video, onCode: value => state.codes.push(value), onError: text => state.errors.push(text)
  }, browser);
  state.tick = () => {
    const scan = state.frames.get(0);
    state.frames.delete(0);
    return scan();
  };
  return state;
}

function released(state) {
  assert.deepEqual(state.tracks.map(track => track.stops), [1, 1]);
  assert.equal(state.frames.size, 0);
  assert.equal(state.timers.size, 0);
  assert.notEqual(state.video.srcObject, state.stream);
}

test("QR only, no audio, and one normalized marker closes the stream once", async () => {
  const state = camera();
  const dispose = state.start();
  await settle();
  const queuedTimeout = state.timers.get(0);
  assert.deepEqual(state.options, { formats: ["qr_code"] });
  assert.deepEqual(state.request, { video: { facingMode: { ideal: "environment" } }, audio: false });
  await state.tick();
  state.detect = () => [{ rawValue: "bad" }, { rawValue: url.replace("globesecure.ca", "other.invalid") }];
  await state.tick();
  assert.equal(state.frames.size, 1);
  assert.equal(state.video.srcObject, state.stream);
  assert.deepEqual(state.tracks.map(track => track.stops), [0, 0]);
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.codes, []);
  state.detect = () => [{ rawValue: "bad" }, { rawValue: url }, { rawValue: " " + code + " " }, { rawValue: code }];
  await state.tick();
  released(state);
  queuedTimeout();
  assert.equal(state.video.srcObject, null);
  assert.deepEqual(state.codes, [code]);
  assert.deepEqual(state.errors, []);
  dispose();
  released(state);
});

test("distinct markers in either order close the camera with one private warning and no code", async () => {
  const other = "b".repeat(32);
  for (const values of [[url, other], [other, url], [url, code, other], [other, code, url]]) {
    const state = camera();
    state.detect = () => values.map(rawValue => ({ rawValue }));
    const dispose = state.start();
    await settle();
    await state.tick();
    released(state);
    dispose();
    released(state);
    assert.deepEqual(state.codes, []);
    assert.equal(state.errors.length, 1);
    assert.match(state.errors[0], /Plusieurs codes/);
    assert.doesNotMatch(state.errors[0], /https?:|globesecure\.ca/);
    for (const marker of [code, other]) assert.ok(!state.errors[0].includes(marker));
  }
});

test("closing during permission, playback or detection ignores late results and preserves a new stream", async () => {
  for (const stage of ["permission", "play", "detect"]) {
    const state = camera();
    const pending = Promise.withResolvers();
    if (stage === "permission") state.browser.navigator.mediaDevices.getUserMedia = () => pending.promise;
    if (stage === "play") state.video.play = () => pending.promise;
    if (stage === "detect") state.detect = () => pending.promise;
    const dispose = state.start();
    await settle();
    if (stage === "detect") state.tick();
    dispose();
    assert.equal(state.timers.size, 0);
    const replacement = {};
    state.video.srcObject = replacement;
    pending.resolve(stage === "permission" ? state.stream : [{ rawValue: code }]);
    await settle();
    released(state);
    assert.equal(state.video.srcObject, replacement);
    assert.deepEqual(state.codes, []);
    assert.deepEqual(state.errors, []);
  }
});

test("closing cancels frame zero and a queued callback cannot inspect the video", async () => {
  const state = camera();
  let attempts = 0;
  state.detect = () => { attempts++; return []; };
  const dispose = state.start();
  await settle();
  const queued = state.frames.get(0);
  dispose();
  released(state);
  await queued();
  assert.equal(attempts, 0);
  assert.equal(state.frames.size, 0);
});

test("unsupported scanners, device errors and lost tracks yield one safe manual fallback", async () => {
  for (const failure of ["unsupported", "permission", "play", "detect", "ended"]) {
    const state = camera();
    if (failure === "unsupported") delete state.browser.BarcodeDetector;
    if (failure === "permission") state.browser.navigator.mediaDevices.getUserMedia = denied;
    if (failure === "play") state.video.play = denied;
    if (failure === "detect") state.detect = denied;
    state.start();
    await settle();
    if (failure === "detect") await state.tick();
    if (failure === "ended") state.tracks[0].dispatchEvent(new Event("ended"));
    if (failure === "unsupported") assert.equal(state.request, undefined);
    if (["play", "detect", "ended"].includes(failure)) released(state);
    assert.equal(state.timers.size, 0);
    assert.equal(state.errors.length, 1);
    assert.match(state.errors[0], /manuellement/);
    assert.doesNotMatch(state.errors[0], /private-device-detail/);
    assert.deepEqual(state.codes, []);
  }
});

function manualFallback(state) {
  assert.deepEqual(state.codes, []);
  assert.equal(state.errors.length, 1);
  assert.match(state.errors[0], /manuellement/);
  assert.ok(!state.errors[0].includes(code));
  assert.doesNotMatch(state.errors[0], /https?:|private-device-detail/);
}

test("a replaced preview stops only the original tracks and restores manual entry", async () => {
  const state = camera();
  state.start();
  await settle();
  const next = {};
  state.video.srcObject = next;
  await state.tick();
  released(state);
  manualFallback(state);
  assert.equal(state.video.srcObject, next);
});

test("one minute covers permission, playback, waiting for a frame and pending detection", async () => {
  for (const stage of ["permission", "play", "frame", "detect"]) {
    const state = camera();
    const pending = Promise.withResolvers();
    if (stage === "permission") state.browser.navigator.mediaDevices.getUserMedia = () => pending.promise;
    if (stage === "play") state.video.play = () => pending.promise;
    if (stage === "detect") state.detect = () => pending.promise;
    const dispose = state.start();
    await settle();
    if (stage === "detect") state.tick();
    const frame = state.frames.get(0);
    if (stage === "frame") assert.equal(typeof frame, "function");
    assert.deepEqual(state.delays, [60000]);
    const timeout = state.timers.get(0);
    state.now += 60000;
    state.timers.delete(0);
    timeout();
    manualFallback(state);
    if (stage === "permission") assert.deepEqual(state.tracks.map(track => track.stops), [0, 0]);
    else released(state);
    const replacement = {};
    state.video.srcObject = replacement;
    pending.resolve(stage === "permission" ? state.stream : [{ rawValue: url }]);
    if (frame) await frame();
    await settle();
    dispose();
    released(state);
    assert.equal(state.video.srcObject, replacement);
    manualFallback(state);
  }
});

test("monotonic elapsed time rejects a detector result at the deadline before the timer fires", async () => {
  for (const elapsed of [59999, 60000, 60001]) {
    const state = camera();
    const pending = Promise.withResolvers();
    state.detect = () => pending.promise;
    state.start();
    await settle();
    const timeout = state.timers.get(0);
    const scanning = state.tick();
    state.now += elapsed;
    pending.resolve([{ rawValue: code }]);
    await scanning;
    released(state);
    timeout();
    if (elapsed >= 60000) manualFallback(state);
    else {
      assert.deepEqual(state.codes, [code]);
      assert.deepEqual(state.errors, []);
    }
  }
});
