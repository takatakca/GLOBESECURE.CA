import test from "node:test";
import assert from "node:assert/strict";
import { assignmentMinute, assignmentTimes } from "../lib/assignment-time.mjs";
import { parseAssignment } from "../lib/assignments.mjs";
import { parseReschedule } from "../lib/reschedule.mjs";

const repeated = "2026-11-01T01:30";
const first = "2026-11-01T05:30:00.000Z";
const second = "2026-11-01T06:30:00.000Z";

test("editing identifies the Montréal minute and only disambiguates the repeated hour", () => {
  assert.deepEqual(assignmentMinute("2027-01-01T04:59:59.999Z"), {
    initialMinute: "2026-12-31T23:59", initialOccurrence: ""
  });
  for (const [iso, initialOccurrence] of [
    ["2026-11-01T05:30:59.999Z", first], ["2026-11-01T06:30:01.123Z", second]
  ]) assert.deepEqual(assignmentMinute(iso), { initialMinute: repeated, initialOccurrence });
});

test("each unchanged boundary keeps its original seconds and milliseconds independently", () => {
  const editing = { starts_at: "2026-07-02T03:45:27.731Z", ends_at: "2026-07-02T05:15:09.012Z" };
  const fields = { startsAt: "2026-07-01T23:45", endsAt: "2026-07-02T01:15" };
  assert.deepEqual(assignmentTimes(fields), {
    startsAt: "2026-07-02T03:45:00.000Z", endsAt: "2026-07-02T05:15:00.000Z"
  });
  assert.deepEqual(assignmentTimes(fields, editing), { startsAt: editing.starts_at, endsAt: editing.ends_at });
  assert.deepEqual(assignmentTimes({ ...fields, startsAt: "2026-07-01T23:46" }, editing), {
    startsAt: "2026-07-02T03:46:00.000Z", endsAt: editing.ends_at
  });
  assert.deepEqual(assignmentTimes({ ...fields, endsAt: "2026-07-02T01:14" }, editing), {
    startsAt: editing.starts_at, endsAt: "2026-07-02T05:14:00.000Z"
  });
  assert.equal(assignmentTimes({ ...fields, startsAtOccurrence: first }, editing), null);
});

test("both autumn choices are required and changing occurrence resets only that instant", () => {
  const fields = { startsAt: repeated, endsAt: repeated, startsAtOccurrence: first, endsAtOccurrence: second };
  const editing = { starts_at: "2026-11-01T05:30:59.999Z", ends_at: "2026-11-01T06:30:01.123Z" };
  assert.deepEqual(assignmentTimes(fields), { startsAt: first, endsAt: second });
  assert.deepEqual(assignmentTimes(fields, editing), { startsAt: editing.starts_at, endsAt: editing.ends_at });
  for (const change of [
    { startsAtOccurrence: "" }, { endsAtOccurrence: undefined }, { startsAtOccurrence: [first] },
    { startsAtOccurrence: "2026-11-01T05:30:00Z" }, { endsAt: "2026-11-01T01:31" },
    { startsAtOccurrence: second, endsAtOccurrence: first }
  ]) assert.equal(assignmentTimes({ ...fields, ...change }, editing), null);
  const later = { ...editing, ends_at: "2026-11-01T07:30:01.123Z" };
  assert.deepEqual(assignmentTimes({
    startsAt: repeated, startsAtOccurrence: second, endsAt: "2026-11-01T02:30"
  }, later), { startsAt: second, endsAt: later.ends_at });
});

test("a shift lasts more than zero and at most sixteen elapsed hours across clock changes", () => {
  const spring = { startsAt: "2026-03-08T00:00", endsAt: "2026-03-08T17:00" };
  const autumn = { startsAt: "2026-11-01T00:00", endsAt: "2026-11-01T15:00" };
  assert.deepEqual(assignmentTimes(spring), {
    startsAt: "2026-03-08T05:00:00.000Z", endsAt: "2026-03-08T21:00:00.000Z"
  });
  assert.deepEqual(assignmentTimes(autumn), {
    startsAt: "2026-11-01T04:00:00.000Z", endsAt: "2026-11-01T20:00:00.000Z"
  });
  assert.equal(assignmentTimes(spring, {
    starts_at: "2026-03-08T05:00:00.000Z", ends_at: "2026-03-08T21:00:00.001Z"
  }), null);
  assert.deepEqual(assignmentTimes({ ...spring, endsAt: spring.startsAt }, {
    starts_at: "2026-03-08T05:00:00.000Z", ends_at: "2026-03-08T05:00:00.001Z"
  }), { startsAt: "2026-03-08T05:00:00.000Z", endsAt: "2026-03-08T05:00:00.001Z" });
  for (const invalid of [
    { ...spring, startsAt: "2026-03-08T02:30" }, { ...spring, endsAt: "2026-03-08T02:00" },
    { ...spring, endsAt: "2026-03-08T17:01" }, { ...autumn, endsAt: "2026-11-01T15:01" },
    { ...spring, endsAt: spring.startsAt }, { ...spring, startsAt: "2026-03-08T17:01" },
    { ...spring, startsAt: [spring.startsAt] }, { ...spring, endsAt: null }
  ]) assert.equal(assignmentTimes(invalid), null);
});

test("creation and rescheduling validate the written calendar before offset conversion", () => {
  const now = Date.parse("2026-02-15T00:00:00Z");
  const input = {
    agentSub: "fixture-agent", title: "Quart de nuit", siteLabel: "Site test",
    assignmentId: "123e4567-e89b-42d3-a456-426614174000", expectedRevision: "9007199254740993",
    startsAt: "2026-02-28T23:30:42.123-05:00", endsAt: "2026-03-01T01:00-05:00"
  };
  const created = parseAssignment(input, now);
  assert.equal(created.startsAt, "2026-03-01T04:30:42.123Z");
  assert.equal(created.endsAt, "2026-03-01T06:00:00.000Z");
  assert.deepEqual(parseReschedule(input, now), {
    ...created, assignmentId: input.assignmentId, expectedRevision: input.expectedRevision
  });
  for (const change of [
    { startsAt: "2026-02-29T00:00-05:00" }, { endsAt: "2026-02-29T01:00-05:00" },
    { startsAt: "2026-02-28T24:00-05:00" }, { endsAt: "2026-02-28T24:00:00.000-05:00" },
    { startsAt: "2026-02-28T23:30-05:60" }, { endsAt: "2026-03-01T01:00+24:00" },
    { startsAt: [input.startsAt] }, { endsAt: [input.endsAt] }, { startsAt: null }, { endsAt: 0 }
  ]) {
    assert.equal(parseAssignment({ ...input, ...change }, now), null);
    assert.equal(parseReschedule({ ...input, ...change }, now), null);
  }
});
