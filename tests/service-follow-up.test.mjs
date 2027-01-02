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
const row = {
  id, author_sub: "fixture-author", service: "chantiers", title: "Entrée du site",
  description: "Demande fictive pour vérifier les accès.", status: "submitted",
  created_at: "2027-01-02T09:00:00.000Z", updated_at: updatedAt, acknowledged_at: null, closed_at: null
};
const all = { status: "", path: [null] };
const listedView = patch => ({ ...current, query: all, page: { ...page, requests: [{ ...row, ...patch }] } });

test("an empty filtered page does not establish a transition or reveal a reference", () => {
  const pending = decisionFollowUp(query, current, { lookup });
  assert.deepEqual(pending, { target: "acknowledged", reference: null });
  const listed = { ...current, page: { ...page, requests: [row] } };
  assert.deepEqual(decisionFollowUp(query, listed, { lookup }), { ...pending, reference: id });
  const missing = { lookup, observed: { missing: true } };
  assert.deepEqual(decisionFollowUp(query, current, missing), { ...pending, comparison: "missing" });
  assert.deepEqual(decisionFollowUp(query, listed, missing),
    { target: "acknowledged", reference: id, comparison: "appeared", status: row.status, updatedAt });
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
    assert.deepEqual(decisionFollowUp(all, listedView({ status }), notice), expected);
    const expired = { ...current, page: null, expired: true, error: "expired" };
    assert.deepEqual(decisionFollowUp(query, expired, notice), expected);
  }
});

test("a newer update or later stage at the same millisecond reports only the changed listed state", () => {
  const newer = "2027-01-02T10:10:00.001Z";
  for (const [before, status, updated_at] of [
    ["submitted", "submitted", newer], ["submitted", "acknowledged", updatedAt],
    ["acknowledged", "closed", newer], ["acknowledged", "closed", updatedAt]
  ]) {
    const notice = { lookup, observed: { status: before, updatedAt } };
    assert.deepEqual(decisionFollowUp(all, listedView({ status, updated_at }), notice), {
      target: "acknowledged", reference: id, comparison: "changed", status, updatedAt: updated_at
    });
  }
});

test("an older update or regressed stage withholds both competing states and dates", () => {
  const notice = { lookup: { id, action: "close" }, observed: { status: "acknowledged", updatedAt } };
  const older = "2027-01-02T10:09:59.999Z";
  for (const [status, updated_at] of [
    ["acknowledged", older], ["closed", older], ["submitted", updatedAt], ["submitted", "2027-01-02T10:10:00.001Z"]
  ]) {
    assert.deepEqual(decisionFollowUp(all, listedView({ status, updated_at }), notice),
      { target: "closed", reference: id, comparison: "inconsistent" });
  }
});

test("a matching card needs a valid status and UTC update even after an explicit missing result", () => {
  for (const observed of [{ missing: true }, { status: "submitted", updatedAt }]) {
    for (const patch of [{ status: "other" }, { status: undefined }, { updated_at: undefined },
      { updated_at: "2027-02-30T10:10:00.000Z" }, { updated_at: "2027-01-02T10:10:00Z" }]) {
      assert.equal(decisionFollowUp(all, listedView(patch), { lookup, observed }), null);
    }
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

test("an unrelated, duplicate or out-of-filter card never replaces the manual observation", () => {
  const notice = { lookup, observed: { status: "acknowledged", updatedAt } };
  const unrelated = listedView({ id: cursor, status: "closed" });
  assert.deepEqual(decisionFollowUp(all, unrelated, notice),
    { target: "acknowledged", reference: id, comparison: "matches", status: "acknowledged", updatedAt });
  for (const requests of [[row, row], [{ ...row, status: "closed" }]]) {
    assert.equal(decisionFollowUp(query, { ...current, page: { ...page, requests } }, notice), null);
  }
});
