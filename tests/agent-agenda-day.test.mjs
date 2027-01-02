import test from "node:test";
import assert from "node:assert/strict";
import { parseAssignmentPage } from "../lib/agent-assignment-page.mjs";
import { agendaPath, validAgentAgenda } from "../lib/agent-agenda.mjs";

const id = n => "de3259ab-129f-4610-8301-" + String(n).padStart(12, "0");
const shift = (n, starts_at, ends_at) => ({
  id: id(n), starts_at, ends_at, title: "Quart de nuit", site_label: "Site test", status: "scheduled"
});
const parse = query => parseAssignmentPage(new URLSearchParams(query));
const first = [null];
const empty = {
  assignments: [], after: null, next_after: null, updates: [], has_more_updates: false,
  checked_at: "2026-11-01T18:00:00.000Z"
};

test("only the updates view accepts a calendar day and sends it with the last cursor", () => {
  const day = "2028-02-29";
  assert.equal(agendaPath(first, null), "/api/agent/assignments?view=updates");
  assert.deepEqual(parse("day=" + day + "&view=updates"), { after: null, updates: true, day });
  const [path, query] = agendaPath([null, id(1), id(2).toUpperCase()], day).split("?");
  assert.equal(path, "/api/agent/assignments");
  assert.equal(new URLSearchParams(query).get("after"), id(2));
  assert.deepEqual(parse(query), { after: id(2), updates: true, day });
  assert.deepEqual(parse({ view: "updates", day, after: id(2).toUpperCase() }), { after: id(2), updates: true, day });
  assert.equal(agendaPath([null, "bad"], day), null);
  for (const invalid of [
    "day=" + day, "after=" + id(1) + "&day=" + day, "view=other&day=" + day,
    "view=updates&day=" + day + "&%64ay=" + day, "view=updates&day=" + day + "&after=bad"
  ]) assert.equal(parse(invalid), null);
});

test("an invalid or blank day cannot silently widen an agenda", () => {
  for (const day of ["", "0000-01-01", "2026-02-29", "2026-4-01", "2026-04-31", " 2026-11-01"]) {
    assert.equal(parse("view=updates&day=" + encodeURIComponent(day)), null);
    assert.equal(agendaPath(first, day), null);
    assert.equal(validAgentAgenda({ ...empty, day }, first, day), false);
    assert.equal(validAgentAgenda(empty, first, day), false);
  }
});

test("the selected day must be echoed even for empty pages, while recent notices remain global", () => {
  const day = "2026-11-01";
  const update = {
    ...shift(1, "2026-11-03T12:00:00.000Z", "2026-11-03T20:00:00.000Z"),
    kind: "changed", updated_at: "2026-10-31T16:00:00.000Z"
  };
  const page = { ...empty, day, updates: [update] };
  assert.ok(validAgentAgenda(page, first, day));
  const path = [null, id(1).toUpperCase()];
  const last = { ...page, after: id(1) };
  assert.ok(validAgentAgenda(last, path, day));
  assert.equal(validAgentAgenda(page, path, day), false);
  assert.equal(validAgentAgenda(last, path, "2026-11-02"), false);
  assert.equal(validAgentAgenda({ ...last, after: id(2) }, path, day), false);
  assert.equal(validAgentAgenda({ ...last, after: id(1).toUpperCase() }, path, day), false);
  assert.equal(validAgentAgenda(empty, first, day), false);
  assert.equal(validAgentAgenda(page, first, "2026-11-02"), false);
  assert.equal(validAgentAgenda(page, first, null), false);
  assert.equal(validAgentAgenda({ ...empty, day: null }, first), false);
  assert.equal(validAgentAgenda({ ...page, updates: [{ ...update, updated_at: "2026-10-01T16:00:00.000Z" }] }, first, day), false);
});

test("all shifts must intersect the selected 23- or 25-hour Montréal day, including overnight shifts", () => {
  const offset = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();
  for (const [day, start, end] of [
    ["2026-03-08", "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"],
    ["2026-11-01", "2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z"]
  ]) {
    const valid = assignments => validAgentAgenda({ ...empty, checked_at: end, day, assignments }, first, day);
    const arriving = shift(1, offset(start, -3600000), offset(start, 1));
    const leaving = shift(2, offset(end, -1), offset(end, 3600000));
    assert.ok(valid([arriving, leaving]));
    assert.ok(valid([shift(3, start, offset(start, 3600000)), { ...leaving, status: "cancelled" }]));
    assert.equal(valid([{ ...arriving, ends_at: start }, leaving]), false);
    assert.equal(valid([arriving, { ...leaving, starts_at: end }]), false);
    assert.equal(valid([leaving, arriving]), false);
    assert.equal(valid([arriving, arriving]), false);
  }
});
