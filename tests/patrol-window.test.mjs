import test from "node:test";
import assert from "node:assert/strict";
import { passageWindow, windowTime } from "../lib/patrol-view.mjs";

const base = {
  display_status: "due", assignment_matches: true,
  created_at: "2027-11-07T04:30:00.000Z", starts_at: "2027-11-07T05:00:00.000Z",
  due_at: "2027-11-07T05:30:00.125Z", grace_minutes: 60,
  ends_at: "2027-11-07T07:00:00.000Z"
};
const end = "2027-11-07T06:30:00.125Z";
const before = "2027-11-07T06:30:00.124Z";

test("assignment end is exclusive even when it coincides with the inclusive grace limit", () => {
  assert.deepEqual(passageWindow(base, end), {
    state: "open", opens: "2027-11-07T05:20:00.125Z", until: end, exclusive: false,
  });
  const tied = { ...base, ends_at: end };
  assert.equal(passageWindow(tied, before).state, "open");
  assert.equal(passageWindow(tied, end).state, "closed");
  assert.equal(passageWindow(tied, end).exclusive, true);
  const shorter = { ...base, ends_at: before };
  assert.equal(passageWindow(shorter, before).state, "closed");
  assert.equal(passageWindow(shorter, before).until, before);
  assert.match(windowTime(base.due_at), /(?:UTC|GMT)\s*[-−]0?4\b/);
  assert.match(windowTime(end), /(?:UTC|GMT)\s*[-−]0?5\b/);
});

test("the window cannot open before creation or the assignment's early allowance", () => {
  for (const patch of [{ created_at: base.due_at }, { starts_at: "2027-11-07T05:40:00.125Z" }]) {
    const plan = { ...base, ...patch };
    const waiting = passageWindow(plan, "2027-11-07T05:30:00.124Z");
    assert.equal(waiting.opens, base.due_at);
    assert.equal(waiting.state, "waiting");
    assert.equal(passageWindow(plan, base.due_at).state, "open");
  }
  assert.equal(passageWindow({ ...base, created_at: end, ends_at: end }, before).state, "closed");
});

test("a different status, moved assignment or missing verified time cannot imply an open window", () => {
  for (const display_status of ["upcoming", "completed", "overdue", "cancelled", "reschedule", "suspended"]) {
    assert.equal(passageWindow({ ...base, display_status }, before), null);
  }
  assert.equal(passageWindow({ ...base, assignment_matches: false }, before), null);
  assert.equal(passageWindow(base, undefined), null);
  assert.equal(passageWindow({ ...base, ends_at: "invalid" }, before), null);
});
