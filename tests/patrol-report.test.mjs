import test from "node:test";
import assert from "node:assert/strict";
import { preparePatrolReport, displayableReport } from "../lib/patrol-report.mjs";
import { exportPatrolReport } from "../lib/patrol-schedule.mjs";

const id = n => "123e4567-e89b-42d3-a456-42661417" + String(n).padStart(4, "0");
const period = { start: "2026-11-01", end: "2026-11-01", hour: "2026-11-01T06:00:00.000Z" };
const checked = Date.parse("2026-11-01T06:44:00Z");
const row = {
  id: id(1), assignment_id: id(2), checkpoint_id: id(3), agent_sub: "agent-a",
  status: "scheduled", assignment_status: "scheduled", assignment_title: "Quart du matin",
  checkpoint_label: "Portail", checkpoint_active: true, site_name: "Dépôt", site_active: true,
  starts_at: new Date("2026-11-01T05:00:00Z"), ends_at: new Date("2026-11-01T12:00:00Z"),
  created_at: new Date("2026-11-01T04:00:00Z"), due_at: new Date("2026-11-01T06:15:00Z"),
  visit_at: new Date("2026-11-01T06:21:00Z"), grace_minutes: 10,
};
const moved = { ...row, id: id(4), checkpoint_id: id(5), assignment_matches: false,
  checkpoint_label: "Autre entrée", agent_sub: null, visit_at: null };

test("PostgreSQL dates and mixed attributions produce the same public values for JSON and CSV", () => {
  const report = preparePatrolReport([row, moved], period, checked);
  assert.deepEqual(report.plans.map(p => p.display_status), ["completed", "reschedule"]);
  assert.ok(displayableReport(JSON.parse(JSON.stringify(report)), period));
  assert.ok(row.due_at instanceof Date);
  assert.equal(Object.hasOwn(moved, "display_status"), false);
  const csv = exportPatrolReport(report.plans).split("\r\n");
  assert.deepEqual(csv[1].split(",").slice(3), [
    '"agent-a"', '"2026-11-01T06:15:00.000Z"', '"10"', '"completed"', '"2026-11-01T06:21:00.000Z"',
  ]);
  assert.deepEqual(csv[2].split(",").slice(3), [
    '""', '"2026-11-01T06:15:00.000Z"', '"10"', '"reschedule"', '""',
  ]);
});

test("no partial result reaches the exporter after an invalid database row or another occurrence", () => {
  for (const patch of [
    { visit_at: row.visit_at }, { agent_sub: row.agent_sub }, { shift_id: id(8) },
    { due_at: new Date("2026-11-01T05:15:00Z") }, { due_at: new Date(NaN) },
    { created_at: null }, { display_status: "reschedule" }, { assignment_matches: null },
  ]) assert.equal(preparePatrolReport([row, { ...moved, ...patch }], period, checked), null);
  assert.deepEqual(preparePatrolReport([], period, checked).plans, []);
  assert.equal(preparePatrolReport(Array(201).fill(row), period, checked), null);
});
