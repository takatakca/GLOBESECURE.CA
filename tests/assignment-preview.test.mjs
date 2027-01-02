import test from "node:test";
import assert from "node:assert/strict";
import { assignmentTimePreview, assignmentTimes } from "../lib/assignment-time.mjs";
import { formatPlannedDuration } from "../lib/agenda-duration.mjs";

const fields = { startsAt: "2027-01-02T08:00", endsAt: "2027-01-03T00:00" };
const editing = { starts_at: "2027-01-02T13:00:00.000Z", ends_at: "2027-01-03T05:00:00.000Z" };

test("only a complete valid pair supplies instants for submission", () => {
  for (const [change, kind] of [
    [{ startsAt: "" }, "incomplete"], [{ endsAt: undefined }, "incomplete"],
    [{ endsAt: "2027-02-29T00:00" }, "invalid"], [{ startsAt: [fields.startsAt] }, "invalid"],
    [{ startsAtOccurrence: editing.starts_at }, "invalid"],
    [{ startsAt: "2027-03-14T02:15" }, "gap"], [{ endsAt: "2027-03-14T02:15" }, "gap"],
    [{ endsAt: fields.startsAt }, "order"], [{ endsAt: "2027-01-02T07:59" }, "order"],
    [{ endsAt: "2027-01-03T00:01" }, "long"],
  ]) {
    const input = { ...fields, ...change };
    assert.deepEqual(assignmentTimePreview(input), { kind });
    assert.equal(assignmentTimes(input), null);
  }
  for (const bad of [{}, { ...editing, starts_at: "invalid" }]) {
    assert.deepEqual(assignmentTimePreview(fields, bad), { kind: "invalid" });
    assert.equal(assignmentTimes(fields, bad), null);
  }
});

test("the preview and submission agree at the 16 hour limit and one millisecond beyond", () => {
  const preview = assignmentTimePreview(fields);
  assert.deepEqual(preview, {
    kind: "ready", elapsedMs: 16 * 3600000,
    times: { startsAt: editing.starts_at, endsAt: editing.ends_at },
  });
  assert.deepEqual(assignmentTimes(fields), preview.times);
  assert.equal(formatPlannedDuration(preview.elapsedMs), "16 h");
  const later = { ...editing, ends_at: "2027-01-03T05:00:00.001Z" };
  assert.deepEqual(assignmentTimePreview(fields, later), { kind: "long" });
  assert.equal(assignmentTimes(fields, later), null);
});
