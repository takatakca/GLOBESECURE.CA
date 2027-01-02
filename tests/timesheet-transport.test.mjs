import test from "node:test";
import assert from "node:assert/strict";
import { timesheetJson } from "./fixtures/timesheet-response.mjs";
import { parseApproval } from "../lib/approval.mjs";
import { loadTimesheet, submitReview } from "../lib/timesheet-transport.mjs";

const shiftId = "123e4567-e89b-42d3-a456-426614174000";
const decision = parseApproval({ shiftId, action: "approve", expectedVersion: "2" });
const receipt = { ok: true, shiftId, status: "approved", reviewVersion: "3" };
const period = { startDay: "2027-01-01", endDay: "2027-01-02" };

test("a matched decision and the following report have independent results", async () => {
  const calls = [];
  const request = (url, options) => {
    calls.push({ url, ...options });
    return calls.length === 1 ? timesheetJson(receipt) : new Response(null, { status: 503 });
  };
  const saved = await submitReview(decision, { request });
  const fresh = await loadTimesheet("supervision", period, { request });
  assert.deepEqual(fresh, { status: 503 });
  assert.deepEqual(saved, { confirmed: true });
  assert.equal(calls.length, 2);
  const [write, read] = calls;
  assert.equal(write.url, "/api/supervision/timesheets/approval");
  assert.equal(write.method, "POST");
  assert.equal(write.redirect, "error");
  assert.equal(write.mode, "same-origin");
  assert.deepEqual(JSON.parse(write.body), { shiftId, action: "approve", expectedVersion: "2" });
  assert.equal(read.method, "GET");
  assert.equal(read.url, "/api/supervision/timesheets?start=2027-01-01&end=2027-01-02");
  assert.notEqual(write.signal, read.signal);
});

test("conflicts need no body and unconfirmed replies never imply a successful save", async () => {
  const conflict = new Response(new ReadableStream(), { status: 409 });
  assert.deepEqual(await submitReview(decision, { request: () => conflict }), { conflict: true });
  assert.equal(conflict.bodyUsed, false);
  for (const reply of [timesheetJson(receipt, { status: 201 }), new Response(JSON.stringify(receipt), { headers: { "Cache-Control": "no-store" } }),
    timesheetJson({ ...receipt, reviewVersion: "1" }), timesheetJson({ ...receipt, error: "private" })]) {
    assert.equal(await submitReview(decision, { request: () => reply }), null);
  }
  let called = false;
  const request = () => { called = true; };
  for (const bad of [null, { ...decision, status: "revoked" }, { ...decision, expectedVersion: "9223372036854775807" }]) {
    assert.equal(await submitReview(bad, { request }), null);
  }
  assert.equal(await loadTimesheet("other", period, { request }), null);
  assert.equal(called, false);
});

for (const stage of ["headers", "body"]) {
  test("late " + stage + " cannot confirm a timed out or abandoned decision", async () => {
    for (const departure of [true, false]) {
      const timers = new Map();
      const clock = {
        setTimeout(callback, ms) { timers.set(0, { callback, ms }); return 0; },
        clearTimeout(token) { timers.delete(token); }
      };
      const owner = new AbortController();
      const entered = Promise.withResolvers();
      const late = Promise.withResolvers();
      let reads = 0;
      const active = [];
      const response = {
        status: 200, headers: new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json" }),
        json() { reads++; entered.resolve(); return late.promise; }
      };
      const pending = submitReview(decision, {
        clock, signal: owner.signal, request(_, { signal }) {
          active.push(signal);
          if (stage === "body") return response;
          entered.resolve();
          return late.promise;
        }
      });
      await entered.promise;
      assert.equal(timers.get(0).ms, 15000);
      if (departure) owner.abort();
      else timers.get(0).callback();
      assert.equal(await pending, null);
      assert.equal(active[0].aborted, true);
      assert.equal(timers.size, 0);
      late.resolve(stage === "body" ? receipt : response);
      await late.promise;
      assert.equal(active.length, 1);
      assert.equal(reads, stage === "body" ? 1 : 0);
    }
  });
}
