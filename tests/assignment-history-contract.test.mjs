import test from "node:test";
import assert from "node:assert/strict";
import { validHistoryPage } from "../lib/assignment-history.mjs";

const id = "123e4567-e89b-42d3-a456-426614174001";
const siteId = "123e4567-e89b-42d3-a456-426614174002";
const query = { id, page: 1, revision: null, minimumRevision: "1" };
const before = {
  title: "Quart de nuit", agentSub: "agent-test", siteLabel: "Hall", siteId: null,
  startsAt: "2028-02-29T06:00:00Z", endsAt: "2028-02-29T22:00:00Z"
};
const after = {
  ...before, siteId, siteLabel: "Entrée sud",
  startsAt: "2028-02-29T06:00:00.123Z", endsAt: "2028-02-29T14:00:00.456Z"
};
const event = {
  actor_sub: "supervisor", changed_at: "2028-02-20T10:00:00.000Z",
  previous_values: before, current_values: after
};
const data = { assignment_id: id, page: 1, revision: "1", events: [event], has_more: false };
const accepts = patch => validHistoryPage({ ...data, events: [{ ...event, ...patch }] }, query);

test("history is bound to the exact assignment and exposes only the public page and event fields", () => {
  assert.equal(validHistoryPage(data, query), true);
  assert.equal(validHistoryPage(data, { ...query, id: id.toUpperCase() }), true);
  for (const patch of [
    { assignment_id: siteId }, { assignment_id: id.toUpperCase() }, { assignment_id: "bad" },
    { tenant_id: "private" }, { page: 2 }, { has_more: true }, { events: [null] }
  ]) assert.equal(validHistoryPage({ ...data, ...patch }, query), false);
  for (const key of Object.keys(data)) {
    const incomplete = { ...data };
    delete incomplete[key];
    assert.equal(validHistoryPage(incomplete, query), false, key);
  }
  for (const patch of [
    { actor_sub: " " }, { actor_sub: null }, { actor_sub: "x".repeat(201) },
    { changed_at: "2027-02-29T10:00:00.000Z" }, { changed_at: "2028-02-20T10:00:00+00:00" },
    { id }, { assignment_id: id }, { internal_note: "private" }
  ]) assert.equal(accepts(patch), false);
});

test("both assignment snapshots require valid public fields and a positive duration up to sixteen hours", () => {
  for (const key of ["previous_values", "current_values"]) {
    const valid = patch => accepts({ [key]: { ...before, ...patch } });
    const legacy = { ...before };
    delete legacy.siteId;
    assert.equal(accepts({ [key]: legacy, changed_at: "2028-02-20T10:00:00Z" }), true);
    assert.equal(valid({ endsAt: "2028-02-29T06:00:00.001Z" }), true);
    assert.equal(accepts({ [key]: null }), false);
    for (const patch of [
      { title: "abcd" }, { title: "x".repeat(141) }, { agentSub: "\t" }, { agentSub: "x".repeat(201) },
      { siteLabel: "AB" }, { siteLabel: "x".repeat(181) }, { siteId: "bad" }, { siteId: [siteId] },
      { tenant_id: "private" }, { assignmentId: id }, { agentSub: null },
      { startsAt: "2028-02-30T06:00:00Z" }, { startsAt: "2028-02-29T06:00:00+00:00" },
      { endsAt: "2028-02-29T24:00:00Z" }, { endsAt: before.startsAt },
      { endsAt: "2028-02-29T05:59:59.999Z" }, { endsAt: "2028-02-29T22:00:00.001Z" }
    ]) assert.equal(valid(patch), false, key + " " + Object.keys(patch)[0]);
  }
});

test("newest changes come first, with ties allowed at serialized precision", () => {
  const older = { ...event, previous_values: { ...before, title: "Premier quart" }, current_values: before };
  const page = { ...data, revision: "2", events: [event, older] };
  assert.equal(validHistoryPage(page, query), true);
  older.changed_at = "2028-02-20T09:59:59.999Z";
  assert.equal(validHistoryPage(page, query), true);
  assert.equal(validHistoryPage({ ...page, events: [older, event] }, query), false);
});

test("minimum and pinned revisions retain bigint precision beyond safe JavaScript integers", () => {
  const revision = "9007199254740992";
  const higher = "9007199254740993";
  const full = { ...data, revision, events: Array(100).fill(event), has_more: true };
  const valid = (minimumRevision, pinned = null) =>
    validHistoryPage(full, { ...query, minimumRevision, revision: pinned });
  assert.equal(valid("9007199254740991"), true);
  assert.equal(valid(revision, revision), true);
  assert.equal(valid(higher), false);
  assert.equal(valid("0", higher), false);
  for (const invalid of ["01", "9223372036854775808", 1]) {
    assert.equal(valid(invalid), false);
    assert.equal(validHistoryPage({ ...full, revision: invalid }, query), false);
  }
});
