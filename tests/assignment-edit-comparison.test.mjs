import test from "node:test";
import assert from "node:assert/strict";
import { compareRequestedEdit } from "../lib/assignment-review.mjs";

const original = Object.freeze({
  id: "123e4567-e89b-42d3-a456-426614174001", agent_sub: "agent-a", title: "Quart de nuit",
  site_id: "123e4567-e89b-42d3-a456-426614174002", site_label: "Entrée nord",
  starts_at: "2027-11-07T05:30:00.123Z", ends_at: "2027-11-07T09:00:00.123Z",
  status: "scheduled", revision: "9007199254740993"
});
const opened = Object.freeze({ ...original, created_at: "2027-10-08T09:00:00.000Z" });
const requested = Object.freeze({ ...original, title: "Quart modifié", agent_sub: "agent-b" });
const next = "9007199254740994";
const otherId = "123e4567-e89b-42d3-a456-426614174003";

test("differences compare the latest values to the request, without inferring a successful write", () => {
  assert.deepEqual(compareRequestedEdit(opened, original, requested), ["title", "agent_sub"]);
  assert.deepEqual(compareRequestedEdit(original, requested, requested), []);
  assert.deepEqual(compareRequestedEdit(opened, { ...requested, revision: next }, requested), []);
  assert.deepEqual(compareRequestedEdit(opened, { ...requested, revision: next, status: "cancelled" }, requested),
    ["status"]);
});

test("the display order includes each changed field once, including same-named sites", () => {
  for (const patch of [{ site_id: otherId }, { site_id: null }, { site_label: "Entrée sud" }]) {
    assert.deepEqual(compareRequestedEdit(opened, { ...requested, ...patch }, requested), ["site_label"]);
  }
  const latest = {
    ...original, revision: next, site_id: otherId, site_label: "Entrée sud", status: "cancelled",
    starts_at: "2027-11-07T06:30:00.123Z", ends_at: "2027-11-07T09:00:00.124Z"
  };
  assert.deepEqual(compareRequestedEdit(opened, latest, requested),
    ["title", "agent_sub", "site_label", "starts_at", "ends_at", "status"]);
});

test("the two Montréal 01:30 instants and one-millisecond changes remain distinguishable", () => {
  const latest = { ...requested, revision: next };
  for (const starts_at of ["2027-11-07T06:30:00.123Z", "2027-11-07T05:30:00.124Z"]) {
    assert.deepEqual(compareRequestedEdit(opened, { ...latest, starts_at }, requested), ["starts_at"]);
  }
  const ends_at = "2027-11-07T09:00:00.122Z";
  assert.deepEqual(compareRequestedEdit(opened, latest, { ...requested, ends_at }), ["ends_at"]);
});

test("missing, stale, foreign or malformed snapshots cannot yield a comparison", () => {
  const latest = { ...requested, revision: next };
  const older = "9007199254740992";
  assert.equal(compareRequestedEdit(null, latest, requested), null);
  assert.equal(compareRequestedEdit(opened, null, requested), null);
  assert.equal(compareRequestedEdit(opened, latest, undefined), null);
  assert.equal(compareRequestedEdit(opened, { ...latest, revision: older }, requested), null);
  assert.equal(compareRequestedEdit(opened, latest, { ...requested, revision: next }), null);
  assert.equal(compareRequestedEdit(opened, latest, { ...requested, status: "cancelled" }), null);
  for (const patch of [
    { id: otherId }, { revision: "01" }, { title: "" }, { agent_sub: " " }, { site_id: "bad" },
    { ends_at: requested.starts_at }, { starts_at: "2027-02-29T05:30:00.123Z" }, { tenant_id: "private" }
  ]) {
    assert.equal(compareRequestedEdit(opened, { ...latest, ...patch }, requested), null);
    assert.equal(compareRequestedEdit(opened, latest, { ...requested, ...patch }), null);
  }
});
