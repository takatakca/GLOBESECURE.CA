import test from "node:test";
import assert from "node:assert/strict";
import { decisionFollowUp } from "../lib/service-follow-up.mjs";

const id = "8a666e87-5ecb-48b4-87ad-f7daee2891b3";
const cursor = "a4ba3568-3bbe-4f7e-9b53-0f84d0dea19f";
const lookup = { id, action: "acknowledge" };
const updatedAt = "2027-01-02T10:10:00.000Z";
const query = { status: "submitted", path: [null, cursor] };
const page = { requests: [], next_after: null };
const current = { query, page, signal: new AbortController().signal };

test("an empty filtered page does not establish a transition or reveal a reference", () => {
  const pending = decisionFollowUp(query, current, { lookup });
  assert.deepEqual(pending, { target: "acknowledged", reference: null });
  const listed = { ...current, page: { requests: [{ id, author_sub: "private" }] } };
  assert.deepEqual(decisionFollowUp(query, listed, { lookup }), { ...pending, reference: id });
  assert.deepEqual(decisionFollowUp(query, listed, { lookup, observed: { missing: true } }),
    { ...pending, comparison: "missing" });
});

test("compare both decisions without asserting success or naming a reviewer", () => {
  for (const [action, target, status, comparison] of [
    ["acknowledge", "acknowledged", "submitted", "different"],
    ["acknowledge", "acknowledged", "acknowledged", "matches"],
    ["acknowledge", "acknowledged", "closed", "advanced"],
    ["close", "closed", "submitted", "different"],
    ["close", "closed", "acknowledged", "different"],
    ["close", "closed", "closed", "matches"]
  ]) {
    const observed = { status, updatedAt, reviewer: "private" };
    const notice = { lookup: { id, action }, observed };
    const expected = { target, reference: id, status, updatedAt, comparison };
    assert.deepEqual(decisionFollowUp(query, current, notice), expected);
    const expired = { ...current, page: null, expired: true, error: "expired" };
    assert.deepEqual(decisionFollowUp(query, expired, notice), expected);
  }
});

test("lost access, missing pages and retired snapshots never supply a comparison", () => {
  const notice = { lookup, observed: { status: "closed", updatedAt } };
  for (const snapshot of [null, { ...current, denied: true }, { ...current, error: "failed" },
    { ...current, query: { ...query } }, { ...current, signal: AbortSignal.abort() },
    { ...current, page: null }, { ...current, signal: null }]) {
    assert.equal(decisionFollowUp(query, snapshot, notice), null);
  }
  for (const observed of [{ denied: true }, { status: "unknown", updatedAt }, { status: "closed" }]) {
    assert.equal(decisionFollowUp(query, current, { lookup, observed }), null);
  }
  const first = { path: [null], status: "" };
  const expired = { ...current, query: first, page: null, expired: true };
  assert.equal(decisionFollowUp(first, expired, notice), null);
});
