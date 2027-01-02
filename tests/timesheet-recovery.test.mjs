import test from "node:test";
import assert from "node:assert/strict";
import { observeReview, reviewMarker, supervisorShiftView } from "../lib/timesheet-review.mjs";

const row = Object.freeze({
  id: "123e4567-e89b-42d3-a456-426614174001", agent_sub: "fixture",
  started_at: "2026-12-01T10:00:00.000Z", stopped_at: "2026-12-01T11:00:00.000Z",
  review_version: "0", review_status: "unreviewed", hours: 1,
});
const marker = Object.freeze(reviewMarker(row));
const updated = { ...row, review_version: "1", review_status: "approved" };

test("only the exact shift on the reread can expose its status, version and filtered position", () => {
  const other = Array.from({ length: 54 }, (_, i) => ({
    ...updated, id: row.id.slice(0, -3) + String(i + 2).padStart(3, "0"),
    agent_sub: "another", review_status: i < 4 ? "revoked" : "approved",
  }));
  const rows = [...other, updated];
  assert.deepEqual(observeReview(marker, rows, "approved"), {
    kind: "matches", version: "1", status: "approved", page: 2, line: 1,
  });
  assert.deepEqual(observeReview(marker, rows), {
    kind: "matches", version: "1", status: "approved", page: 2, line: 5,
  });
  for (const selection of [[], other, supervisorShiftView(rows, "another").rows,
    supervisorShiftView(rows, "fixture", true).rows]) {
    assert.deepEqual(observeReview(marker, selection), { kind: "missing" });
  }
  assert.deepEqual(observeReview(marker, rows, "unreviewed"), { kind: "missing" });
});

test("the marker holds no note, identity or request and malformed rereads have no usable result", () => {
  assert.deepEqual(marker, { id: row.id, version: "0", previous: "unreviewed", requested: "approved" });
  assert.equal(reviewMarker({ ...row, agent_sub: "" }), null);
  for (const bad of [
    null, {}, { ...marker, note: "extra" }, { ...marker, previous: "revoked", requested: "revoked" },
    { ...marker, version: "00" }, { ...marker, id: [row.id] }, { ...marker, requested: "pending" }
  ]) assert.deepEqual(observeReview(bad, [updated]), { kind: "unavailable" });
  for (const entries of [null, [updated, updated], [{ ...updated, review_version: "01" }],
    [{ ...updated, hours: 2 }], [{ ...updated, note: "extra" }]]) {
    assert.deepEqual(observeReview(marker, entries), { kind: "unavailable" });
  }
});
