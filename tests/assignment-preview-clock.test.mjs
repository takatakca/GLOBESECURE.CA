import test from "node:test";
import assert from "node:assert/strict";
import { assignmentTimePreview } from "../lib/assignment-time.mjs";

const repeated = "2026-11-01T01:30";
const first = "2026-11-01T05:30:00.000Z";
const second = "2026-11-01T06:30:00.000Z";
const hour = 3_600_000;
const ready = (startsAt, endsAt, elapsedMs) => ({ kind: "ready", times: { startsAt, endsAt }, elapsedMs });

test("the same Montréal clock range spans three hours in spring and five in autumn", () => {
  for (const [day, start, end, hours] of [
    ["2026-03-08", "05:00", "08:00", 3],
    ["2026-11-01", "04:00", "09:00", 5]
  ]) {
    const fields = { startsAt: day + "T00:00", endsAt: day + "T04:00" };
    assert.deepEqual(assignmentTimePreview(fields),
      ready(day + "T" + start + ":00.000Z", day + "T" + end + ":00.000Z", hours * hour));
  }
});

test("each repeated boundary needs its own exact occurrence", () => {
  const fields = { startsAt: repeated, endsAt: repeated, startsAtOccurrence: first, endsAtOccurrence: second };
  assert.deepEqual(assignmentTimePreview(fields), ready(first, second, hour));
  for (const change of [
    { startsAtOccurrence: undefined }, { endsAtOccurrence: "" },
    { startsAtOccurrence: "2026-11-01T05:31:00.000Z" }, { endsAtOccurrence: "2026-11-01T07:30:00.000Z" }
  ]) assert.equal(assignmentTimePreview({ ...fields, ...change }).kind, "occurrence");
});

test("changing the repeated start resets only that instant and preserves the exact saved end", () => {
  const editing = { starts_at: "2026-11-01T05:30:10.500Z", ends_at: "2026-11-01T07:30:11.625Z" };
  const fields = { startsAt: repeated, endsAt: "2026-11-01T02:30" };
  assert.equal(assignmentTimePreview(fields, editing).kind, "occurrence");
  assert.deepEqual(assignmentTimePreview({ ...fields, startsAtOccurrence: first }, editing),
    ready(editing.starts_at, editing.ends_at, 2 * hour + 1125));
  assert.deepEqual(assignmentTimePreview({ ...fields, startsAtOccurrence: second }, editing),
    ready(second, editing.ends_at, hour + 11625));
});
