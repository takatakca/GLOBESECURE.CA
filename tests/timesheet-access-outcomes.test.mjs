import test from "node:test";
import assert from "node:assert/strict";
import { loadAgentHistory } from "../lib/agent-history.mjs";
import { prepareTimesheetCsv } from "../lib/timesheet-export.mjs";
import { reviewDecision } from "../lib/timesheet-review.mjs";
import { submitReview } from "../lib/timesheet-transport.mjs";
import { timesheetPeriod } from "../lib/timesheets.mjs";

const period = timesheetPeriod("2024-02-29", "2024-02-29");
const shift = {
  id: "123e4567-e89b-42d3-a456-426614174000", agent_sub: "fixture",
  started_at: "2024-02-29T10:00:00.000Z", stopped_at: "2024-02-29T11:00:00.000Z",
  hours: 1, review_status: "unreviewed", review_version: "0"
};

for (const [name, run] of [
  ["agent history", options => loadAgentHistory(period, options)],
  ["CSV preparation", options => prepareTimesheetCsv({ period, entries: [shift] }, options)],
  ["review decision", options => submitReview(reviewDecision(shift), options)]
]) {
  for (const status of [401, 403]) {
    test(name + " recognizes only a direct, current HTTP " + status + " refusal", async () => {
      for (const scenario of ["current", "redirected", "aborted"]) {
        const owner = new AbortController();
        const reply = Promise.withResolvers();
        let calls = 0, reads = 0;
        const pending = run({
          signal: owner.signal,
          request() { calls++; return reply.promise; }
        });
        assert.equal(calls, 1);
        if (scenario === "aborted") owner.abort();
        reply.resolve({
          status, redirected: scenario === "redirected",
          headers: new Headers({ "Content-Type": "application/json" }),
          json() { reads++; return { error: "private response" }; }
        });
        const outcome = await pending;
        if (scenario === "current") assert.deepEqual(outcome, { denied: true });
        else if (scenario === "aborted") assert.equal(outcome, null);
        else assert.equal(outcome?.denied, undefined);
        assert.equal(calls, 1, scenario);
        assert.equal(reads, 0, scenario);
      }
    });
  }
}
