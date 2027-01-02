import test from "node:test";
import assert from "node:assert/strict";
import { timesheetJson } from "./fixtures/timesheet-response.mjs";
import { reviewDecision, reviewEntries } from "../lib/timesheet-review.mjs";
import { loadTimesheet, submitReview } from "../lib/timesheet-transport.mjs";
import { prepareTimesheetCsv } from "../lib/timesheet-export.mjs";
import { exportTimesheets, timesheetPeriod } from "../lib/timesheets.mjs";

const range = { start: "2024-02-29", end: "2024-02-29" };
const period = timesheetPeriod(range.start, range.end, Date.parse("2024-03-01T12:00:00Z"));
const entries = Array.from({ length: 51 }, (_, n) => ({
  id: "123e4567-e89b-42d3-a456-" + String(51 - n).padStart(12, "0"),
  agent_sub: "fixture-" + n, started_at: "2024-02-29T22:00:00.000Z",
  stopped_at: "2024-03-01T01:00:00.000Z", hours: 3, review_status: "unreviewed", review_version: "0"
}));
const last = entries.at(-1);
const report = { period, entries };
const payload = { period: range, entries, limit: 2000 };
const receipt = { ok: true, shiftId: last.id, status: "approved", reviewVersion: "1" };

function* malformed(value) {
  yield { ...value, note: "private" };
  for (const key of Object.keys(value)) {
    const rest = { ...value };
    delete rest[key];
    yield rest;
    // Keep the expected key count and a readable value, but move the key off the object.
    yield Object.assign(Object.create({ [key]: value[key] }), rest, { extra: true });
  }
}

test("exact reports remain reviewable and exportable across pages", async () => {
  assert.equal(reviewEntries(payload, period), entries);
  assert.deepEqual(await prepareTimesheetCsv(report, { request: () => timesheetJson(payload) }),
    { csv: exportTimesheets(entries) });
  for (const [review_status, review_version, action] of [
    ["unreviewed", "0", "approve"], ["approved", "1", "revoke"], ["revoked", "2", "approve"]
  ]) {
    const decision = reviewDecision({ ...last, review_status, review_version });
    assert.equal(decision.action, action);
    assert.equal(decision.expectedVersion, review_version);
    assert.equal(decision.shiftId, last.id);
  }
});

test("supervisor reports and periods require exactly their own fields", () => {
  for (const invalid of malformed(payload)) assert.equal(reviewEntries(invalid, period), null);
  for (const invalid of malformed(range)) assert.equal(reviewEntries({ ...payload, period: invalid }, period), null);
});

test("a malformed final row prevents review, decisions and CSV on either side of the fresh read", async () => {
  const states = [null, "pending", "Approved", ["approved"]].map(review_status => ({ ...last, review_status }));
  for (const row of [...malformed(last), ...states, { ...last, hours: 4 }, { ...last, review_version: 0 }]) {
    const rows = [...entries.slice(0, -1), row];
    const invalid = { ...payload, entries: rows };
    assert.equal(reviewDecision(row), null);
    assert.equal(reviewEntries(invalid, period), null);
    let calls = 0;
    const request = () => {
      calls++;
      return { status: 200, headers: new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json" }), json: () => invalid };
    };
    assert.equal(await prepareTimesheetCsv({ period, entries: rows }, { request }), null);
    assert.equal(calls, 0);
    assert.equal(await prepareTimesheetCsv(report, { request }), null);
    assert.equal(calls, 1);
  }
});

test("HTTP 200 with Content-Range cannot supply a report or confirm a decision", async () => {
  const decision = reviewDecision(last);
  assert.deepEqual(await submitReview(decision, { request: () => timesheetJson(receipt) }), { confirmed: true });
  for (const [method, run] of [
    ["GET", request => loadTimesheet("supervision", period, { request })],
    ["GET", request => loadTimesheet("agent", period, { request })],
    ["GET", request => prepareTimesheetCsv(report, { request })],
    ["POST", request => submitReview(decision, { request })]
  ]) {
    const methods = [];
    let reads = 0;
    const result = await run((_, options) => {
      methods.push(options.method);
      return {
        status: 200, headers: new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json", "Content-Range": "bytes 0-99/200" }),
        json() { reads++; return method === "POST" ? receipt : payload; }
      };
    });
    assert.equal(result, null);
    assert.deepEqual(methods, [method]);
    assert.equal(reads, 0);
  }
});
