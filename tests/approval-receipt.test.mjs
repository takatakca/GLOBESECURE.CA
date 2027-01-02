import test from "node:test";
import assert from "node:assert/strict";
import { matchesApprovalReceipt, nextReviewVersion, parseApproval } from "../lib/approval.mjs";

const shiftId = "123e4567-e89b-42d3-a456-426614174000";
const otherShift = "123e4567-e89b-42d3-a456-426614174001";
const maximum = "9223372036854775807";
const decision = (action, expectedVersion) => parseApproval({ shiftId, action, expectedVersion });

test("review versions advance exactly through the PostgreSQL bigint limit", () => {
  for (const [current, next] of [
    ["0", "1"], ["9", "10"], ["999", "1000"],
    ["9007199254740992", "9007199254740993"], ["9007199254740993", "9007199254740994"],
    ["9223372036854775806", maximum]
  ]) assert.equal(nextReviewVersion(current), next);
  for (const invalid of [maximum, "9223372036854775808", "1".repeat(20), null, undefined,
    0, 1n, ["1"], {}, "", "00", "01", "+1", "-1", " 1", "1\n", "1.0", "1e2", "0x10"]) {
    assert.equal(nextReviewVersion(invalid), null);
  }
});

test("a receipt identifies the shift, action outcome and exact successor of the displayed review", () => {
  for (const [action, expectedVersion, status, reviewVersion] of [
    ["approve", "0", "approved", "1"],
    ["revoke", "1", "revoked", "2"],
    ["approve", "9007199254740992", "approved", "9007199254740993"],
    ["approve", "9223372036854775806", "approved", maximum]
  ]) {
    const change = decision(action, expectedVersion);
    const receipt = { ok: true, shiftId, status, reviewVersion };
    assert.equal(matchesApprovalReceipt(receipt, change), true);
    for (const wrong of [
      { shiftId: otherShift }, { shiftId: shiftId.toUpperCase() }, { shiftId: [shiftId] },
      { status: status === "approved" ? "revoked" : "approved" }, { status: action },
      { reviewVersion: expectedVersion }, { reviewVersion: "0" + reviewVersion },
      { reviewVersion: Number(reviewVersion) }, { reviewVersion: [reviewVersion] }
    ]) assert.equal(matchesApprovalReceipt({ ...receipt, ...wrong }, change), false);
  }
});

test("a previous approval cannot confirm a later approval after revocation", () => {
  const again = decision("approve", "2");
  const receipt = { ok: true, shiftId, status: "approved", reviewVersion: "3" };
  assert.equal(matchesApprovalReceipt(receipt, again), true);
  for (const reviewVersion of ["1", "4", null, "9223372036854775808"]) {
    assert.equal(matchesApprovalReceipt({ ...receipt, reviewVersion }, again), false);
  }
  const exhausted = decision("approve", maximum);
  for (const reviewVersion of [null, maximum, "9223372036854775808"]) {
    assert.equal(matchesApprovalReceipt({ ...receipt, reviewVersion }, exhausted), false);
  }
});

test("missing, contradictory or additional receipt fields cannot confirm a decision", () => {
  const change = decision("revoke", "1");
  const receipt = { ok: true, shiftId, status: "revoked", reviewVersion: "2" };
  for (const key of Object.keys(receipt)) {
    const partial = { ...receipt };
    delete partial[key];
    assert.equal(matchesApprovalReceipt(partial, change), false, key);
  }
  for (const payload of [null, undefined, false, "ok", {}, [receipt], { ...receipt, ok: false },
    { ...receipt, ok: "true" }, { ...receipt, error: null }, { ...receipt, note: "synthetic" }]) {
    assert.equal(matchesApprovalReceipt(payload, change), false);
  }
});
