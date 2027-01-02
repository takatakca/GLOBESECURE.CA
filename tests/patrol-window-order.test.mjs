import test from "node:test";
import assert from "node:assert/strict";
import { patrolView } from "../lib/patrol-view.mjs";
import { exportPatrolReport } from "../lib/patrol-schedule.mjs";

const checkedAt = "2027-06-01T12:00:00.000Z";
const at = minute => new Date(Date.parse(checkedAt) + minute * 60_000).toISOString();
const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
function row(n, due, grace, end = 120, fields = {}) {
  return Object.freeze({
    id: id(n), assignment_id: id(n + 100), checkpoint_id: id(n + 200),
    assignment_title: "Quart de jour", checkpoint_label: "Porte " + n,
    site_name: "Site de test", agent_sub: "agent-" + n, checkpoint_active: true, site_active: true,
    assignment_status: "scheduled", status: "scheduled", display_status: "due", visit_at: null,
    created_at: at(-90), starts_at: at(-60), ends_at: at(end), due_at: at(due), grace_minutes: grace,
    ...fields
  });
}

test("closing order ranks live windows before paging and keeps equal deadlines stable across pages", () => {
  // These assignments have ended, even though their grace periods are still running.
  const closed = [row(1, -20, 30, -1), row(2, -19, 30, -2)];
  const longGrace = row(3, -18, 100);
  const middle = Array.from({ length: 23 }, (_, i) => row(4 + i, -17 + i, 28));
  const firstTie = row(28, 6, 29);
  const secondTie = row(27, 7, 28);
  const shortShift = row(29, 8, 90, 9);
  const due = [...closed, longGrace, ...middle, firstTie, secondTie, shortShift];
  const excluded = [
    row(30, -35, 10, 120, { display_status: "overdue" }),
    row(31, -33, 5, 120, { display_status: "overdue" }),
    row(32, -25, 30, 120, { display_status: "suspended", checkpoint_active: false })
  ];
  const report = Object.freeze([...excluded, ...due]);
  const csv = exportPatrolReport(report);
  const counts = { all: 32, due: 29, overdue: 2, suspended: 1, upcoming: 0, completed: 0, cancelled: 0, reschedule: 0 };
  assert.deepEqual(patrolView(report, "due", 1, "closing", checkedAt), {
    rows: [shortShift, ...middle, firstTie], counts, total: 29, page: 1, pages: 2, first: 1, last: 25
  });
  assert.deepEqual(patrolView(report, "due", 2, "closing", checkedAt), {
    rows: [secondTie, longGrace, ...closed], counts, total: 29, page: 2, pages: 2, first: 26, last: 29
  });
  assert.deepEqual(patrolView(report, "due").rows, due.slice(0, 25));
  assert.deepEqual(patrolView(report, "due", 2).rows, due.slice(25));
  for (const status of ["all", "overdue", "suspended"]) {
    assert.deepEqual(patrolView(report, status, 1, "closing", checkedAt), patrolView(report, status));
  }
  assert.deepEqual(report, [...excluded, ...due]);
  assert.equal(exportPatrolReport(report), csv);
});

test("when every due window has closed, paging keeps the report order", () => {
  const rows = Array.from({ length: 26 }, (_, i) => row(i + 1, -30, 45, -1 - i));
  const first = patrolView(rows, "due", 1, "closing", checkedAt);
  const last = patrolView(rows, "due", 99, "closing", checkedAt);
  assert.deepEqual(first.rows, rows.slice(0, 25));
  assert.deepEqual(last.rows, [rows[25]]);
  assert.equal(last.page, 2);
  assert.equal(last.counts.due, 26);
});
