import test from "node:test";
import assert from "node:assert/strict";
import { clearPatrolPlace, patrolView, selectPatrolPlaces } from "../lib/patrol-view.mjs";
import { exportPatrolReport } from "../lib/patrol-schedule.mjs";

const report = Object.freeze(Array.from({ length: 200 }, (_, i) => Object.freeze({
  site_name: i >= 173 ? "Marché" : "Gare",
  checkpoint_label: "Porte " + i, assignment_title: "Service", agent_sub: null,
  due_at: "2027-01-02T10:00:00.000Z", grace_minutes: i === 199 ? 5 : 15,
  display_status: i === 174 ? "reschedule" : "overdue", visit_at: null,
})));

test("a match on row 200 can rank first without changing the full report and CSV", () => {
  const csv = exportPatrolReport(report);
  const filtered = selectPatrolPlaces(report, "marCHE");
  const first = patrolView(filtered, "overdue", 1, "longest");
  assert.equal(first.counts.all, 27);
  assert.equal(first.counts.overdue, 26);
  assert.equal(first.counts.reschedule, 1);
  assert.equal(first.pages, 2);
  assert.equal(first.rows[0], report[199]);
  assert.deepEqual(patrolView(filtered, "overdue", 2, "longest").rows, [report[198]]);
  assert.deepEqual(patrolView(filtered, "reschedule").rows, [report[174]]);
  assert.equal(exportPatrolReport(report), csv);
  assert.equal(csv.split("\r\n").length, 202);
});

test("a refresh clamps only the filtered page and clearing a query retains the selected order", () => {
  const refreshed = selectPatrolPlaces(report.slice(0, -1), "marche");
  const next = patrolView(refreshed, "overdue", 2, "longest");
  assert.equal(next.page, 1);
  assert.equal(next.total, 25);
  const empty = patrolView(selectPatrolPlaces(report, "absent"), "overdue", 2, "longest");
  assert.deepEqual([empty.page, empty.total, empty.counts.all], [1, 0, 0]);
  const selection = Object.freeze({ query: "marché", status: "overdue", order: "longest", page: 2 });
  assert.deepEqual(clearPatrolPlace(selection), { ...selection, page: 1, query: "" });
  const unfiltered = { ...selection, query: "" };
  assert.equal(clearPatrolPlace(unfiltered), unfiltered);
});
