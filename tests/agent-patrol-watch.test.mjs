import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { setImmediate as settle } from "node:timers/promises";
import { watchAgentPatrol } from "../lib/agent-patrol-watch.mjs";

const url = "/api/agent/patrol/schedule?view=page";
const cursor = "123e4567-e89b-42d3-a456-426614174000";
const page = { checked_at: "2026-11-01T06:30:00.000Z", plans: [], after: null, next_after: null };
const later = { ...page, checked_at: "2026-11-01T06:31:00.000Z" };
const json = (value = page, options = {}) => Response.json(value, options);

async function watch({ hidden = false, path = [], minimumCheckedAt = null } = {}) {
  const doc = Object.assign(new EventTarget(), { hidden });
  const win = new EventTarget();
  const calls = [], results = [];
  const deadlines = new Map(), intervals = new Map();
  let next = 0;
  win.setTimeout = (fn, ms) => { assert.equal(ms, 15000); deadlines.set(next, fn); return next++; };
  win.setInterval = (fn, ms) => { assert.equal(ms, 60000); intervals.set(next, fn); return next++; };
  win.clearTimeout = key => deadlines.delete(key);
  win.clearInterval = key => intervals.delete(key);
  function request(path, options) {
    const pending = Promise.withResolvers();
    calls.push({ path, options, ...pending });
    return pending.promise;
  }
  const dispose = watchAgentPatrol(path, result => results.push(result), { doc, win, request, minimumCheckedAt });
  await settle();
  return {
    calls, results, deadlines, intervals,
    visibility(value) { doc.hidden = value; doc.dispatchEvent(new Event("visibilitychange")); },
    navigate(type, persisted = false) { win.dispatchEvent(Object.assign(new Event(type), { persisted })); },
    tick() { for (const fn of [...intervals.values()]) fn(); },
    expire() { for (const fn of [...deadlines.values()]) fn(); },
    async dispose() {
      dispose();
      await settle();
      assert.equal(deadlines.size + intervals.size, 0);
      assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
      for (const event of ["pageshow", "pagehide"]) assert.equal(getEventListeners(win, event).length, 0);
    }
  };
}

function expectError(result) {
  assert.deepEqual(Object.keys(result), ["error"]);
  assert.match(result.error, /\S/);
  assert.doesNotMatch(result.error, /private-marker/);
}

test("the current page is fetched only while visible and cleared on concealment", async () => {
  const f = await watch({ hidden: true, path: [cursor] });
  assert.equal(f.calls.length, 0);
  f.visibility(false);
  f.navigate("pageshow");
  await settle();
  assert.equal(f.calls.length, 1);
  const [initial] = f.calls;
  assert.equal(initial.path, url + "&after=" + cursor);
  assert.equal(initial.options.method, "GET");
  assert.equal(initial.options.cache, "no-store");
  assert.equal(initial.options.redirect, "error");
  assert.equal(initial.options.credentials, "same-origin");
  assert.equal(initial.options.mode, "same-origin");
  const requested = { ...page, after: cursor };
  initial.resolve(json(requested));
  await settle();
  assert.deepEqual(f.results.at(-1), { page: requested });
  assert.equal(f.deadlines.size, 0);
  f.visibility(true);
  assert.equal(f.results.at(-1), null);
  f.tick();
  await settle();
  assert.equal(f.calls.length, 1);
  f.visibility(false);
  await settle();
  assert.equal(f.calls.length, 2);
  await f.dispose();
  assert.ok(f.calls[1].options.signal.aborted);
  const count = f.results.length;
  f.calls[1].resolve(json({ ...later, after: cursor }));
  await settle();
  assert.equal(f.results.length, count);
});

test("a newer empty first page cannot replace a restored final page", async () => {
  const path = [cursor.toUpperCase()];
  const f = await watch({ path });
  path.length = 0;
  const requested = { ...page, after: cursor };
  f.calls[0].resolve(json(requested));
  await settle();
  assert.deepEqual(f.results.at(-1), { page: requested });
  f.navigate("pageshow", true);
  await settle();
  f.calls[1].resolve(json(later));
  await settle();
  expectError(f.results.at(-1));
  assert.equal(f.results.filter(result => result?.page).length, 1);
  f.tick();
  await settle();
  const recovered = { ...later, after: cursor };
  f.calls[2].resolve(json(recovered));
  await settle();
  assert.deepEqual(f.results.at(-1), { page: recovered });
  assert.ok(f.calls.every(call => call.path === url + "&after=" + cursor));
  await f.dispose();
});

test("pagehide blocks reads until pageshow and a cached restore invalidates any prior request", async () => {
  const f = await watch();
  assert.equal(f.calls[0].path, url);
  f.navigate("pagehide", true);
  assert.ok(f.calls[0].options.signal.aborted);
  assert.equal(f.results.at(-1), null);
  f.visibility(false);
  f.tick();
  await settle();
  assert.equal(f.calls.length, 1);
  f.navigate("pageshow", true);
  f.visibility(false);
  await settle();
  assert.equal(f.calls.length, 2);
  f.navigate("pageshow", true);
  await settle();
  assert.ok(f.calls[1].options.signal.aborted);
  assert.equal(f.calls.length, 3);
  f.calls[2].resolve(json());
  await settle();
  const count = f.results.length;
  f.calls[0].resolve(json(later));
  f.calls[1].resolve(json(later));
  await settle();
  assert.equal(f.results.length, count);
  assert.deepEqual(f.results.at(-1), { page });
  await f.dispose();
});

for (const stage of ["headers", "body"]) {
  test("a stalled " + stage + " response cannot overwrite a successful refresh after timeout", async () => {
    const f = await watch();
    const late = Promise.withResolvers();
    if (stage === "body") {
      const reading = Promise.withResolvers();
      f.calls[0].resolve(Object.assign(json(), { json() { reading.resolve(); return late.promise; } }));
      await reading.promise;
    }
    f.expire();
    await settle();
    assert.ok(f.calls[0].options.signal.aborted);
    expectError(f.results.at(-1));
    assert.equal(f.deadlines.size, 0);
    assert.equal(f.calls.length, 1);
    f.tick();
    await settle();
    f.calls[1].resolve(json());
    await settle();
    const count = f.results.length;
    if (stage === "headers") f.calls[0].resolve(json(later));
    else late.resolve(later);
    await settle();
    assert.equal(f.results.length, count);
    assert.deepEqual(f.results.at(-1), { page });
    assert.equal(f.calls.length, 2);
    await f.dispose();
  });
}

test("partial, redirected, wrong-type and malformed pages fail without a retry", async () => {
  for (const response of [
    json(page, { status: 206 }), json(page, { headers: { "Content-Range": "bytes 0-49/100" } }),
    Object.defineProperty(json(), "redirected", { value: true }),
    json(page, { headers: { "Content-Type": "text/plain" } }),
    json({ ...page, agent_sub: "private-marker" })
  ]) {
    const f = await watch();
    f.calls[0].resolve(response);
    await settle();
    expectError(f.results.at(-1));
    assert.equal(f.calls.length, 1);
    await f.dispose();
  }
});

test("server time cannot regress across refreshes or from a previous page", async () => {
  const f = await watch();
  f.calls[0].resolve(json(later));
  await settle();
  assert.deepEqual(f.results.at(-1), { page: later });
  f.tick();
  await settle();
  f.calls[1].resolve(json());
  await settle();
  expectError(f.results.at(-1));
  await f.dispose();
  const next = await watch({ path: [cursor], minimumCheckedAt: later.checked_at });
  next.calls[0].resolve(json({ ...page, after: cursor }));
  await settle();
  expectError(next.results.at(-1));
  await next.dispose();
});
