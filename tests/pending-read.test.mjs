import assert from "node:assert/strict";
import test from "node:test";
import { startPendingRead } from "../lib/pending-read.mjs";
import { pendingPage } from "../lib/pending-reports.mjs";

const cursor = "285042dd-72d4-4036-986b-df3c88bc0bbe";
const page = pendingPage([{
  id: "649dafaf-9e52-4448-abc8-1e41bd850a36", category: "access",
  created_at: "2027-01-02T02:00:00.000Z", summary: "Observation interne pour le contrôle."
}], cursor);

function clock() {
  let timer;
  return {
    setTimeout(callback, ms) {
      assert.equal(ms, 15000);
      assert.equal(timer, undefined);
      timer = callback;
      return 0;
    },
    clearTimeout(id) { assert.equal(id, 0); timer = undefined; },
    expire() { timer(); },
    check() { assert.equal(timer, undefined); }
  };
}

for (const stage of ["headers", "body"]) {
  for (const kind of ["timeout", "cancelled"]) {
    test(kind + " during " + stage + " closes the read even when abort is ignored", async () => {
      const late = Promise.withResolvers();
      const reading = Promise.withResolvers();
      const time = clock();
      const calls = [];
      const read = startPendingRead(cursor, {}, (url, options) => {
        calls.push({ url, options });
        if (stage === "headers") return late.promise;
        return { status: 200, headers: new Headers({ "Content-Type": "application/json" }),
          json() { reading.resolve(); return late.promise; } };
      }, time);
      if (stage === "body") await reading.promise;
      if (kind === "timeout") time.expire();
      else read.cancel();
      assert.deepEqual(await read.result, { kind });
      assert.equal(calls[0].options.signal.aborted, true);
      read.cancel();
      time.check();
      let parsed = false;
      late.resolve(stage === "headers" ? { status: 200, headers: new Headers({ "Content-Type": "application/json" }),
        json() { parsed = true; return page; } } : page);
      await late.promise;
      assert.equal(parsed, false);
      assert.deepEqual(await read.result, { kind });
      assert.equal(calls.length, 1);
      // Retrying must issue only a fresh GET at the same cursor.
      const retry = startPendingRead(cursor, {}, (url, options) => {
        calls.push({ url, options });
        return Response.json(page);
      }, time);
      assert.deepEqual(await retry.result, { kind: "ready", page });
      assert.equal(calls.length, 2);
      for (const { url, options } of calls) {
        assert.equal(url, "/api/supervision/reports/pending?cursor=" + cursor);
        assert.equal(options.method, "GET");
        assert.equal(options.body, undefined);
        assert.equal(options.cache, "no-store");
        assert.equal(options.redirect, "error");
      }
      time.check();
    });
  }
}

test("wrong cursor, redirected, partial and malformed responses cannot populate the incident menu", async () => {
  for (const response of [
    Response.json({ ...page, cursor: null }), { status: 200, redirected: true,
      headers: new Headers({ "Content-Type": "application/json" }), json: () => page },
    Response.json(page, { status: 206 }), Response.json(page, { status: 403 }),
    new Response("{"), Response.json({ ...page, incidents: [null] })
  ]) {
    const time = clock();
    const read = startPendingRead(cursor, {}, () => response, time);
    assert.deepEqual(await read.result, { kind: "unavailable" });
    time.check();
  }
  let calls = 0;
  const invalid = startPendingRead("not-an-id", {}, () => calls++);
  assert.deepEqual(await invalid.result, { kind: "unavailable" });
  assert.equal(calls, 0);
});

test("a filtered GET carries only the current query and ignores replies for another selection", async () => {
  const filters = { day: "2027-01-01", category: "access" };
  const filtered = pendingPage(page.incidents, cursor, filters);
  for (const data of [filtered, page, { ...filtered, day: "2027-01-02" }]) {
    const calls = [];
    const pending = startPendingRead(cursor, { ...filters, summary: "private" }, (url, options) => {
      calls.push([url, options.method, options.body]);
      return Response.json(data);
    });
    assert.equal((await pending.result).kind, data === filtered ? "ready" : "unavailable");
    assert.deepEqual(calls, [[
      "/api/supervision/reports/pending?cursor=" + cursor + "&day=2027-01-01&category=access", "GET", undefined
    ]]);
  }
});
