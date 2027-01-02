import test from "node:test";
import assert from "node:assert/strict";
import { montrealInstants as patrolInstants, resolveMontrealTime as resolvePatrolDue,
  formatMontrealTime as formatPatrolTime } from "../lib/montreal-clock.mjs";
import { parsePatrolSchedule } from "../lib/patrol-schedule.mjs";

const repeated = "2026-11-01T01:30";
const occurrences = ["2026-11-01T05:30:00.000Z", "2026-11-01T06:30:00.000Z"];

test("unique Montréal minutes resolve across seasons, leap day and UTC rollover", () => {
  for (const [local, utc] of [
    ["2026-03-08T01:59", "2026-03-08T06:59:00.000Z"],
    ["2026-03-08T03:00", "2026-03-08T07:00:00.000Z"],
    ["2026-07-01T00:00", "2026-07-01T04:00:00.000Z"],
    ["2026-11-01T00:59", "2026-11-01T04:59:00.000Z"],
    ["2026-11-01T02:00", "2026-11-01T07:00:00.000Z"],
    ["2026-12-31T23:59", "2027-01-01T04:59:00.000Z"],
    ["2028-02-29T13:17", "2028-02-29T18:17:00.000Z"]
  ]) {
    assert.deepEqual(patrolInstants(local), [utc], local);
    assert.equal(resolvePatrolDue(local), utc);
    assert.equal(resolvePatrolDue(local, ""), utc);
    assert.equal(resolvePatrolDue(local, utc), null);
    assert.equal(resolvePatrolDue(local, occurrences[0]), null);
  }
});

test("invalid local input and the missing spring hour never roll forward", () => {
  for (const value of [null, [repeated], "", "0000-01-01T00:00", "2026-02-29T12:00", "2026-04-31T08:00",
    "2026-03-08T02:00", "2026-03-08T02:30", "2026-03-08T02:59", "2026-03-08T24:00",
    "2026-03-08T03:60", "2026-3-08T03:00", "2026-03-08 03:00", repeated + " ",
    repeated + ":00", repeated + "Z", repeated + "-04:00"]) {
    assert.deepEqual(patrolInstants(value), []);
    assert.equal(resolvePatrolDue(value), null);
    assert.equal(resolvePatrolDue(value, occurrences[0]), null);
  }
});

test("the repeated hour requires an explicit instant for the current local minute", () => {
  assert.deepEqual(patrolInstants(repeated), occurrences);
  for (const utc of occurrences) {
    assert.equal(resolvePatrolDue(repeated, utc), utc);
    assert.equal(resolvePatrolDue("2026-11-01T01:31", utc), null);
  }
  for (const stale of [undefined, null, "", 0, [occurrences[0]], "2026-11-01T05:30:00Z", repeated + "-05:00"]) {
    assert.equal(resolvePatrolDue(repeated, stale), null);
  }
});

test("the two Montréal 01:30 labels include distinct French UTC offsets", () => {
  const local = new Intl.DateTimeFormat("fr-CA", {
    timeZone: "America/Toronto", timeZoneName: "longOffset", hour: "2-digit", minute: "2-digit"
  });
  const labels = occurrences.map(utc => {
    const offset = local.formatToParts(new Date(utc)).find(part => part.type === "timeZoneName").value;
    const label = formatPatrolTime(utc);
    assert.ok(label.includes(offset), label);
    return label;
  });
  assert.notEqual(labels[0], labels[1]);
});

const ids = {
  assignmentId: "123e4567-e89b-42d3-a456-426614174000",
  checkpointId: "123e4567-e89b-42d3-a456-426614174001"
};

test("explicit offsets preserve valid instants and reject in-range calendar rollover", () => {
  const now = Date.parse("2026-02-01T00:00:00.000Z");
  for (const dueAt of ["2026-02-29T10:00-05:00", "2026-02-30T11:00:00+01:00",
    "2026-04-31T09:00-04:00", "2026-03-01T24:00-05:00", "2026-03-01T24:00:00.000+00:00"]) {
    assert.equal(parsePatrolSchedule({ ...ids, dueAt }, now), null, dueAt);
  }
  for (const [dueAt, utc] of [
    ["2026-02-28T23:59:59.123-05:00", "2026-03-01T04:59:59.123Z"],
    ["2026-03-01T00:15+05:30", "2026-02-28T18:45:00.000Z"]
  ]) assert.equal(parsePatrolSchedule({ ...ids, dueAt }, now)?.dueAt, utc);
  const autumn = Date.parse("2026-10-31T12:00:00.000Z");
  for (const [i, offset] of ["-04:00", "-05:00"].entries()) {
    assert.equal(parsePatrolSchedule({ ...ids, dueAt: repeated + offset }, autumn)?.dueAt, occurrences[i]);
  }
});
