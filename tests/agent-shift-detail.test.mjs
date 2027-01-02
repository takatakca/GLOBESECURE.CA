import test from "node:test";
import assert from "node:assert/strict";
import { agentHistoryEntries, agentShiftDetail } from "../lib/agent-history.mjs";
import { timesheetPeriod } from "../lib/timesheets.mjs";

const row = Object.freeze({
  id: "123e4567-e89b-42d3-a456-426614174001", hours: 1,
  started_at: "2026-01-01T05:30:12.345Z", stopped_at: "2026-01-01T06:30:12.345Z",
  review_status: "unreviewed",
});

test("each personal detail keeps the reference even for identical clock times and different states", () => {
  const period = timesheetPeriod("2026-01-01", "2026-01-01", Date.parse("2026-01-02T00:00:00Z"));
  const rows = [row, { ...row, id: row.id.slice(0, -1) + "2", review_status: "approved" },
    { ...row, id: row.id.slice(0, -1) + "3", review_status: "revoked" }];
  const visible = agentHistoryEntries({
    period: { start: period.startDay, end: period.endDay }, entries: rows
  }, period);
  assert.deepEqual(visible.map(item => agentShiftDetail(item).reference), rows.map(item => item.id));
  assert.deepEqual(visible.map(item => agentShiftDetail(item).start.utc), rows.map(item => item.started_at));
});

test("personal details cannot project supervisor rows, invalid boundaries or inconsistent hours", () => {
  for (const change of [
    { agent_sub: "other" }, { review_version: "1" }, { notes: "private" }, { tenant_id: "other" },
    { id: [row.id] }, { id: "unknown" }, { review_status: "pending" }, { hours: 1.01 },
    { started_at: "2026-01-01T00:30:12.345-05:00" }, { stopped_at: "2026-01-01T06:30:12Z" },
    { started_at: "2026-02-29T05:30:12.345Z" }, { stopped_at: row.started_at },
  ]) assert.equal(agentShiftDetail({ ...row, ...change }), null);
  for (const key of Object.keys(row)) {
    const draft = { ...row };
    delete draft[key];
    assert.equal(agentShiftDetail(draft), null);
  }
  for (const invalid of [null, {}, [row]]) assert.equal(agentShiftDetail(invalid), null);
});
