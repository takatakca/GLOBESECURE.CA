import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { setImmediate as settle } from "node:timers/promises";
import { watchAgentAgenda } from "../lib/agent-agenda-watch.mjs";

const cursor = "123e4567-e89b-42d3-a456-426614174000";
const url = "/api/agent/assignments?view=updates";
const page = {
  assignments: [], after: null, next_after: null, updates: [], has_more_updates: false,
  checked_at: "2027-03-14T07:00:00.000Z"
};
const json = (data = page, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store", ...headers } });

function fixture(path = [null], hidden = false, minimumCheckedAt = null) {
  const doc = Object.assign(new EventTarget(), { hidden });
  const win = new EventTarget();
  const deadlines = new Map(), intervals = new Map();
  const calls = [], results = [];
  let next = 0;
  win.setTimeout = (fn, ms) => { assert.equal(ms, 15000); deadlines.set(next, fn); return next++; };
  win.clearTimeout = id => deadlines.delete(id);
  win.setInterval = (fn, ms) => { assert.equal(ms, 60000); intervals.set(next, fn); return next++; };
  win.clearInterval = id => intervals.delete(id);
  function request(path, options) {
    const pending = Promise.withResolvers();
    calls.push({ path, options, ...pending });
    return pending.promise;
  }
  const dispose = watchAgentAgenda(path, value => results.push(value), { doc, win, request, minimumCheckedAt });
  return {
    calls, results, deadlines, intervals, dispose,
    visibility(value) { doc.hidden = value; doc.dispatchEvent(new Event("visibilitychange")); },
    navigate(type, persisted = false) { win.dispatchEvent(Object.assign(new Event(type), { persisted })); },
    tick() { for (const fn of [...intervals.values()]) fn(); },
    expire() { for (const fn of [...deadlines.values()]) fn(); },
    cleaned() {
      assert.equal(deadlines.size + intervals.size, 0);
      assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
      for (const event of ["pagehide", "pageshow"]) assert.equal(getEventListeners(win, event).length, 0);
    }
  };
}

function expectError(value) {
  assert.deepEqual(Object.keys(value), ["error"]);
  assert.match(value.error, /\S/);
  assert.doesNotMatch(value.error, /private-marker/);
}

test("a hidden mount waits, refreshes the selected page and retires pending work on disposal", async () => {
  const f = fixture([null, cursor], true);
  f.tick();
  assert.equal(f.calls.length, 0);
  f.visibility(false);
  f.navigate("pageshow");
  assert.equal(f.calls.length, 1);
  const [first] = f.calls;
  assert.equal(first.path, url + "&after=" + cursor);
  assert.equal(first.options.method, "GET");
  const requested = { ...page, after: cursor };
  first.resolve(json(requested));
  await settle();
  assert.deepEqual(f.results.at(-1), { page: requested });
  assert.equal(f.deadlines.size, 0);
  f.visibility(true);
  assert.equal(f.results.at(-1), null);
  assert.equal(f.intervals.size, 0);
  f.tick();
  assert.equal(f.calls.length, 1);
  f.visibility(false);
  assert.equal(f.calls.length, 2);
  f.dispose();
  assert.ok(f.calls[1].options.signal.aborted);
  const count = f.results.length;
  f.calls[1].resolve(json(requested));
  f.navigate("pageshow", true);
  await settle();
  assert.equal(f.results.length, count);
  assert.equal(f.calls.length, 2);
  f.cleaned();
});

test("pagehide alone withdraws the agenda until pageshow and ignores an earlier pending read", async () => {
  const f = fixture();
  assert.equal(f.calls[0].path, url);
  f.calls[0].resolve(json());
  await settle();
  assert.deepEqual(f.results.at(-1), { page });
  f.tick();
  f.navigate("pagehide", true);
  assert.equal(f.results.at(-1), null);
  assert.equal(f.intervals.size + f.deadlines.size, 0);
  assert.ok(f.calls[1].options.signal.aborted);
  f.visibility(false);
  f.tick();
  assert.equal(f.calls.length, 2);
  f.navigate("pageshow", true);
  f.visibility(false);
  assert.equal(f.calls.length, 3);
  const current = { ...page, checked_at: "2027-03-14T07:02:00.000Z" };
  f.calls[2].resolve(json(current));
  await settle();
  f.calls[1].resolve(json());
  await settle();
  assert.deepEqual(f.results.filter(Boolean), [{ page }, { page: current }]);
  f.dispose();
  f.cleaned();
});

test("a stalled body times out once and its late success cannot replace a fresh agenda", async () => {
  const f = fixture();
  const body = Promise.withResolvers(), reading = Promise.withResolvers();
  f.calls[0].resolve(Object.assign(json(), { json() { reading.resolve(); return body.promise; } }));
  await reading.promise;
  f.tick();
  assert.equal(f.calls.length, 1);
  f.expire();
  await settle();
  expectError(f.results.at(-1));
  assert.ok(f.calls[0].options.signal.aborted);
  assert.equal(f.calls.length, 1);
  assert.equal(f.deadlines.size, 0);
  f.tick();
  f.calls[1].resolve(json());
  await settle();
  body.resolve({ ...page, checked_at: "2027-03-14T07:01:00.000Z" });
  await settle();
  assert.deepEqual(f.results.at(-1), { page });
  assert.equal(f.results.filter(Boolean).length, 2);
  f.dispose();
  f.cleaned();
});

test("partial, redirected and invalid responses cannot publish an agenda", async () => {
  for (const response of [
    json(page, 206), json(page, 200, { "Content-Range": "bytes 0-10/20" }),
    Object.defineProperty(json(), "redirected", { value: true }),
    json({ ...page, agent_sub: "private-marker" }), json({ error: "private-marker" }, 503),
    Object.defineProperty(json({}, 403), "redirected", { value: true })
  ]) {
    const f = fixture();
    f.calls[0].resolve(response);
    await settle();
    expectError(f.results.at(-1));
    assert.equal(f.calls.length, 1);
    f.dispose();
    f.cleaned();
  }
});

test("a current denial retires the schedule and prevents history and timer restarts", async () => {
  for (const status of [401, 403]) {
    const f = fixture();
    f.calls[0].resolve(json());
    await settle();
    f.tick();
    const refusal = json({ error: "private-marker" }, status);
    f.calls[1].resolve(refusal);
    await settle();
    assert.equal(refusal.bodyUsed, false);
    assert.deepEqual(f.results, [{ page }, { denied: true }]);
    assert.equal(f.deadlines.size, 0);
    assert.equal(f.intervals.size, 0);
    f.visibility(true);
    f.visibility(false);
    f.navigate("pageshow", true);
    f.tick();
    assert.equal(f.calls.length, 2);
    assert.deepEqual(f.results.at(-1), { denied: true });
    f.dispose();
    f.cleaned();
    const fresh = fixture();
    assert.equal(fresh.calls.length, 1);
    assert.equal(fresh.calls[0].options.method, "GET");
    fresh.calls[0].resolve(json());
    await settle();
    assert.deepEqual(fresh.results, [{ page }]);
    fresh.dispose();
    fresh.cleaned();
  }
});

test("a denial from a retired page cannot withdraw a later verified schedule", async () => {
  const f = fixture();
  f.navigate("pagehide");
  f.navigate("pageshow", true);
  f.calls[1].resolve(json());
  await settle();
  f.calls[0].resolve(json({}, 403));
  await settle();
  assert.deepEqual(f.results.at(-1), { page });
  assert.equal(f.intervals.size, 1);
  f.dispose();
  f.cleaned();
});

test("a later refresh cannot replace an agenda with an older server timestamp", async () => {
  const f = fixture();
  f.calls[0].resolve(json());
  await settle();
  assert.deepEqual(f.results.at(-1), { page });
  f.tick();
  f.calls[1].resolve(json({ ...page, checked_at: "2027-03-14T06:59:59.999Z" }));
  await settle();
  expectError(f.results.at(-1));
  f.dispose();
  f.cleaned();
});

test("after a notice or a restore, an empty first page cannot replace a later empty page", async () => {
  const path = [null, cursor.toUpperCase()];
  const f = fixture(path);
  path.pop();
  const requested = { ...page, after: cursor };
  f.calls[0].resolve(json(requested));
  await settle();
  assert.deepEqual(f.results.at(-1), { page: requested });
  f.navigate("pageshow", true);
  assert.equal(f.results.at(-1), null);
  f.calls[1].resolve(json({ ...page, checked_at: "2027-03-14T07:01:00.000Z" }));
  await settle();
  expectError(f.results.at(-1));
  f.tick();
  const fresh = { ...requested, checked_at: "2027-03-14T07:02:00.000Z" };
  f.calls[2].resolve(json(fresh));
  await settle();
  assert.deepEqual(f.results.at(-1), { page: fresh });
  assert.ok(f.calls.every(call => call.path === url + "&after=" + cursor));
  f.dispose();
  f.cleaned();
});

test("a restored page rechecks even without pagehide and honors the previous cursor's timestamp", async () => {
  const f = fixture([null, cursor], false, page.checked_at);
  f.navigate("pageshow", true);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].options.signal.aborted, true);
  assert.equal(f.results.at(-1), null);
  f.calls[0].resolve(json({ ...page, after: cursor }));
  f.calls[1].resolve(json({ ...page, after: cursor, checked_at: "2027-03-14T06:59:59.999Z" }));
  await settle();
  expectError(f.results.at(-1));
  assert.equal(f.results.filter(Boolean).length, 1);
  f.dispose();
  f.cleaned();
});
