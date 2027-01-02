import test from "node:test";
import assert from "node:assert/strict";
import { deadlineMinute, formatTaskTime, taskDeadline } from "../lib/site-task-deadline.mjs";

const autumn = { starts_at: "2027-11-07T05:50:00.000Z", ends_at: "2027-11-07T06:10:00.000Z" };
const beforeAutumn = Date.parse(autumn.starts_at) - 1;
const repeated = "2027-11-07T01:05";
const first = "2027-11-07T05:05:00.000Z";
const second = "2027-11-07T06:05:00.000Z";

test("a revision comparison shows the exact local occurrence and submillisecond differences", () => {
  const precise = formatTaskTime("2027-11-07T05:05:00.000001Z");
  assert.match(precise, /000001/);
  assert.equal(precise, formatTaskTime("2027-11-07T01:05:00.000001-04:00"));
  assert.notEqual(precise, formatTaskTime("2027-11-07T01:05:00.000001-05:00"));
  assert.notEqual(precise, formatTaskTime("2027-11-07T05:05:00.000002Z"));
  assert.equal(formatTaskTime(first), formatTaskTime("2027-11-07T05:05:00.000000Z"));
  assert.match(formatTaskTime("2027-11-07T05:05:07.01234Z"), /012340/);
  assert.equal(formatTaskTime("invalide"), "Heure indisponible");
});

test("the autumn shift runs from the first 01:50 to the second 01:10, inclusive", () => {
  const due = (dueAt, dueAtOccurrence) => taskDeadline({ dueAt, dueAtOccurrence }, autumn, beforeAutumn);
  assert.equal(due("2027-11-07T01:50", autumn.starts_at), autumn.starts_at);
  assert.equal(due("2027-11-07T01:10", autumn.ends_at), autumn.ends_at);
  assert.equal(due("2027-11-07T01:49", "2027-11-07T05:49:00.000Z"), null);
  assert.equal(due("2027-11-07T01:11", "2027-11-07T06:11:00.000Z"), null);
  assert.equal(due(repeated, first), null);
  assert.equal(due(repeated, second), second);
  assert.equal(taskDeadline({ atEnd: true }, autumn, beforeAutumn), autumn.ends_at);
  for (const occurrence of [undefined, "", null, [second], "2027-11-07T06:05:00Z", autumn.ends_at]) {
    assert.equal(due(repeated, occurrence), null);
  }
});

test("editing preserves subminute precision only for the original minute and occurrence", () => {
  const now = Date.parse("2027-11-07T04:00:00.000Z");
  for (const [due_at, initialOccurrence, other] of [
    ["2027-11-07T05:05:59.999Z", first, second],
    ["2027-11-07T06:05:07.031Z", second, first],
  ]) {
    const editing = { starts_at: "2027-11-07T05:00:00.000Z", ends_at: autumn.ends_at, due_at };
    assert.deepEqual(deadlineMinute(due_at), { initialMinute: repeated, initialOccurrence });
    assert.equal(taskDeadline({ dueAt: repeated, dueAtOccurrence: initialOccurrence }, editing, now), due_at);
    assert.equal(taskDeadline({ dueAt: repeated, dueAtOccurrence: other }, editing, now), other);
    assert.equal(taskDeadline({ dueAt: repeated }, editing, now), null);
    assert.equal(taskDeadline({ dueAt: "2027-11-07T01:06", dueAtOccurrence: initialOccurrence }, editing, now), null);
    assert.equal(taskDeadline({ atEnd: true }, editing, now), editing.ends_at);
  }
});

test("the spring gap has no deadline and does not roll forward to a valid later time", () => {
  const shift = { starts_at: "2027-03-14T06:00:00.000Z", ends_at: "2027-03-14T08:00:00.000Z" };
  const now = Date.parse(shift.starts_at);
  assert.equal(taskDeadline({ dueAt: "2027-03-14T01:59" }, shift, now), "2027-03-14T06:59:00.000Z");
  assert.equal(taskDeadline({ dueAt: "2027-03-14T03:00", dueAtOccurrence: "" }, shift, now), "2027-03-14T07:00:00.000Z");
  for (const dueAt of ["2027-03-14T02:00", "2027-03-14T02:59", "2027-03-14T03:00Z", ["2027-03-14T03:00"]]) {
    assert.equal(taskDeadline({ dueAt }, shift, now), null);
  }
  assert.equal(taskDeadline({ dueAt: "2027-03-14T03:00", dueAtOccurrence: "2027-03-14T07:00:00.000Z" }, shift, now), null);
});

test("a short shift can use its precise end even when no whole minute falls inside it", () => {
  const shift = { starts_at: "2027-07-01T16:00:20.000Z", ends_at: "2027-07-01T16:00:29.123Z" };
  const now = Date.parse(shift.starts_at) - 1;
  const end = Date.parse(shift.ends_at);
  const dueAt = "2027-07-01T12:00";
  assert.equal(taskDeadline({ dueAt }, shift, now), null);
  assert.equal(taskDeadline({ dueAt: "2027-07-01T12:01" }, shift, now), null);
  assert.equal(taskDeadline({ atEnd: true }, shift, end - 1), shift.ends_at);
  assert.equal(taskDeadline({ atEnd: true }, shift, end), null);
  assert.equal(taskDeadline({ atEnd: true }, shift, end + 1), null);
  for (const mixed of [
    { atEnd: true, dueAt }, { atEnd: true, dueAtOccurrence: second }, { atEnd: "true" }, {}
  ]) assert.equal(taskDeadline(mixed, shift, now), null);
});

test("the future cutoff applies to the preserved instant, while a changed minute resets seconds", () => {
  const due_at = "2027-01-01T04:59:42.456Z";
  const editing = { starts_at: "2027-01-01T04:00:00.000Z", ends_at: "2027-01-01T06:00:00.000Z", due_at };
  const dueAt = "2026-12-31T23:59";
  assert.deepEqual(deadlineMinute(due_at), { initialMinute: dueAt, initialOccurrence: "" });
  assert.equal(taskDeadline({ dueAt }, editing, Date.parse(due_at) - 1), due_at);
  assert.equal(taskDeadline({ dueAt }, editing, Date.parse(due_at)), null);
  const shortened = { ...editing, ends_at: "2027-01-01T04:59:42.455Z" };
  assert.equal(taskDeadline({ dueAt }, shortened, Date.parse(editing.starts_at)), null);
  assert.equal(taskDeadline({ atEnd: true }, shortened, Date.parse(editing.starts_at)), shortened.ends_at);
  assert.equal(taskDeadline({ dueAt: "2027-01-01T00:00" }, editing, Date.parse(due_at)), "2027-01-01T05:00:00.000Z");
});
