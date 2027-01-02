import test from "node:test";
import assert from "node:assert/strict";
import { prepareTimesheetCsv } from "../lib/timesheet-export.mjs";
import { reviewDecision } from "../lib/timesheet-review.mjs";
import { loadTimesheet, submitReview } from "../lib/timesheet-transport.mjs";
import { exportTimesheets, timesheetPeriod } from "../lib/timesheets.mjs";

const range = { start: "2024-02-29", end: "2024-02-29" };
const period = timesheetPeriod(range.start, range.end);
const shift = {
  id: "123e4567-e89b-42d3-a456-426614174000", review_status: "unreviewed",
  started_at: "2024-02-29T10:00:00.000Z", stopped_at: "2024-02-29T11:00:00.000Z", hours: 1
};
const entries = [{ ...shift, agent_sub: "fixture", review_version: "0" }];
const report = { period: range, entries, limit: 2000 };
const history = { period: range, entries: [shift] };
const receipt = { ok: true, shiftId: shift.id, status: "approved", reviewVersion: "1" };

const json = "application/json";
const policy = "private, no-store";
const allowed = [
  ["no-store", json],
  [policy, 'application/json ; charset = "UTF-8"'],
  ["no-cache, no-store, must-revalidate", "Application/JSON; Charset=UTF-8"],
  ["PRIVATE, NO-STORE, proxy-revalidate, no-transform, max-age=0, s-maxage=0", "application/json; charset=utf-8"]
];
const refused = [
  ...[null, "", "private", "no-cache, max-age=0", "x-no-store", "no-store=true",
    'private="no-store"', 'extension="value, no-store, other"', "no-store, public",
    "no-store, max-age=1", "no-store, s-maxage=60", "no-store, stale-if-error=30",
    "no-store, immutable", "no-store, private=field"].map(value => [value, json]),
  ...[null, "", "text/json", "application/json, application/json", "application/json; charset=latin1",
    "application/json; charset=UTF-8, text/plain", "application/json; charset=utf-8; charset=utf-8",
    "application/json; profile=other"].map(value => [policy, value]),
  [policy, json, ""], [policy, json, "bytes 0-50/100"]
];

for (const [name, run, payload, success] of [
  ["report", options => loadTimesheet("supervision", period, options), report, { status: 200, payload: report }],
  ["agent", options => loadTimesheet("agent", period, options), history, { status: 200, payload: history }],
  ["review", options => submitReview(reviewDecision(entries[0]), options), receipt, { confirmed: true }],
  ["CSV preflight", options => prepareTimesheetCsv({ period, entries }, options), report, { csv: exportTimesheets(entries) }]
]) {
  for (const [accepted, cases] of [[true, allowed], [false, refused]]) {
    test(name + (accepted ? " accepts complete private JSON" : " rejects unsafe headers before decoding"), async () => {
      for (const [cache, type, range] of cases) {
        const headers = new Headers();
        if (cache !== null) headers.set("Cache-Control", cache);
        if (type !== null) headers.set("Content-Type", type);
        if (range !== undefined) headers.set("Content-Range", range);
        const context = JSON.stringify([...headers]);
        let calls = 0, reads = 0;
        const result = await run({
          request() {
            calls++;
            return { status: 200, redirected: false, headers, json() { reads++; return payload; } };
          }
        });
        assert.equal(calls, 1, context);
        assert.equal(reads, accepted ? 1 : 0, context);
        assert.deepEqual(result, accepted ? success : null, context);
      }
    });
  }
}
