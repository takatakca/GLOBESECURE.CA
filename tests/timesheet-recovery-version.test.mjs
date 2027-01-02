import test from "node:test";
import assert from "node:assert/strict";
import { observeReview, reviewMarker } from "../lib/timesheet-review.mjs";

function shift(review_status, review_version) {
  return Object.freeze({
    id: "123e4567-e89b-42d3-a456-426614174000",
    agent_sub: "123e4567-e89b-42d3-a456-426614174001",
    started_at: "2024-02-29T10:00:00.000Z", stopped_at: "2024-02-29T11:00:00.000Z",
    hours: 1, review_status, review_version
  });
}

for (const [previous, requested, version, next, later, older] of [
  ["unreviewed", "approved", "0", "1", "2", null],
  ["approved", "revoked", "1", "2", "3", "0"],
  ["revoked", "approved", "9223372036854775804", "9223372036854775805",
    "9223372036854775806", "9223372036854775803"]
]) {
  test("review recovery from " + previous + " distinguishes the next decision from later changes", () => {
    const row = shift(previous, version);
    const marker = reviewMarker(row);
    assert.deepEqual(marker, { id: row.id, version, previous, requested });
    const kind = (status, revision) => observeReview(marker, [shift(status, revision)]).kind;

    assert.equal(kind(previous, version), "unchanged");
    assert.equal(kind(requested, version), "unavailable");
    if (older !== null) assert.equal(kind(requested, older), "unavailable");
    assert.equal(kind(requested, next), "matches");
    assert.equal(kind(requested === "approved" ? "revoked" : "approved", next), "different");
    for (const status of ["unreviewed", "approved", "revoked"]) {
      assert.equal(kind(status, later), "later");
    }
  });
}
