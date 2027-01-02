import test from "node:test";
import assert from "node:assert/strict";
import { overlapPage } from "../lib/timesheet-detail.mjs";

const hour = 3_600_000;
const at = ms => new Date(Date.UTC(2024, 2, 1) + ms).toISOString();
function shift(n, start, stop, review_status = "unreviewed", agent_sub = "agent-é") {
  return Object.freeze({
    id: "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0"), agent_sub,
    started_at: at(start), stopped_at: at(stop), hours: Math.round((stop - start) / 36000) / 100,
    review_status, review_version: { unreviewed: "0", approved: "1", revoked: "9007199254740994" }[review_status]
  });
}

test("a one-millisecond overlap counts, but a touching endpoint or an indirect overlap does not", () => {
  const target = shift(1, 0, hour);
  const edge = shift(2, hour - 1, 2 * hour, "revoked");
  const indirect = shift(3, 1.5 * hour, 3 * hour);
  const entries = Object.freeze([
    indirect, shift(4, hour, 2 * hour), edge, shift(5, hour / 2, hour / 2), target, shift(6, -hour, 0)
  ]);
  assert.deepEqual(overlapPage(entries, target), {
    page: 1, pages: 1, total: 1,
    items: [{
      reference: "Quart " + edge.id, start: edge.started_at, stop: edge.stopped_at,
      hours: "1.00 h", status: "Approbation retirée", version: "Version 9007199254740994",
      sharedStart: "2024-03-01T00:59:59.999Z", sharedStop: "2024-03-01T01:00:00.000Z"
    }]
  });
});

test("only exact agent matches appear, in report order across statuses, with read-only evidence", () => {
  const target = shift(1, 0, 2 * hour, "approved");
  const nested = shift(9, hour, 1.5 * hour);
  const sameTime = shift(4, 0, 2 * hour, "approved");
  const earlier = shift(2, -hour, hour, "revoked");
  const others = ["Agent-é", "agent-é ", "agent-e\u0301"].map((sub, i) =>
    shift(10 + i, 0, 2 * hour, "approved", sub));
  const entries = Object.freeze([nested, ...others, sameTime, target, earlier]);
  assert.deepEqual(overlapPage(entries, target), {
    page: 1, pages: 1, total: 3,
    items: [
      { reference: "Quart " + nested.id, start: at(hour), stop: at(1.5 * hour),
        hours: "0.50 h", status: "Non vérifié", version: "Version 0",
        sharedStart: at(hour), sharedStop: at(1.5 * hour) },
      { reference: "Quart " + sameTime.id, start: at(0), stop: at(2 * hour),
        hours: "2.00 h", status: "Approuvé", version: "Version 1",
        sharedStart: at(0), sharedStop: at(2 * hour) },
      { reference: "Quart " + earlier.id, start: at(-hour), stop: at(hour),
        hours: "2.00 h", status: "Approbation retirée", version: "Version 9007199254740994",
        sharedStart: at(0), sharedStop: at(hour) }
    ]
  });
});
