import test from "node:test";
import assert from "node:assert/strict";
import { validVisitPage, visitHistoryParams, visitHistoryUrl } from "../lib/patrol-history.mjs";
import { readShiftVisits } from "../lib/patrol-history-store.mjs";

const shiftId = "fc699e9b-2e1f-492e-9747-3278e9605928";
const after = "a53677dd-d009-42c6-8854-854321006816";
const parse = value => visitHistoryParams(new URLSearchParams(value));

test("a broken shift or cursor never falls back to all shifts", () => {
  assert.deepEqual(parse(""), { legacy: true });
  assert.deepEqual(parse({ shiftId }), { shiftId, after: null });
  assert.deepEqual(parse({ shiftId, after }), { shiftId, after });
  for (const input of ["shiftId=", "shiftId=bad", { after }, { shiftId, after: "" },
    { shiftId, tenant: "other" }, "shiftId="+shiftId+"&%73hiftId="+shiftId,
    "shiftId="+shiftId+"&after="+after+"&after="+after]) assert.equal(parse(input), null);
  assert.equal(visitHistoryUrl(null, null), "/api/agent/patrol");
  assert.equal(visitHistoryUrl(null, after), null);
  assert.equal(visitHistoryUrl([shiftId], null), null);
  assert.equal(visitHistoryUrl(shiftId, "bad"), null);
  assert.equal(visitHistoryUrl(shiftId, after), "/api/agent/patrol?shiftId="+shiftId+"&after="+after);
});

test("a missing shift, missing anchor and empty shift are distinct", async () => {
  const read = (rows, scope = { shiftId, after }) => readShiftVisits({ async query(_sql, values) {
    assert.deepEqual(values, ["org", "agent", scope.shiftId, scope.after, 51]);
    return { rows };
  }}, { tenant: "org", sub: "agent" }, scope);
  assert.deepEqual(await read([]), { error: "shift_changed" });
  assert.deepEqual(await read([{ id: null, valid_anchor: false }]), { error: "page_missing" });
  for (const scope of [{ shiftId, after: null }, { shiftId, after },
    { shiftId: shiftId.toUpperCase(), after: after.toUpperCase() }]) {
    const empty = await read([{ id: null, valid_anchor: true }], scope);
    assert.deepEqual(empty, { ...scope, visits: [], next_after: null });
    assert.ok(validVisitPage(empty, scope.shiftId, scope.after));
  }
  const rows = Array.from({ length: 51 }, (_, i) => ({
    valid_anchor: true, id: "60544f66-041c-4ac1-a05d-" + String(i).padStart(12, "0"),
    visited_at: new Date("2027-01-01T00:00:00.123Z"), label: "Entrée", site_name: "Est", agent_sub: "internal"
  }));
  const page = await read(rows);
  assert.equal(page.shiftId, shiftId);
  assert.equal(page.after, after);
  assert.equal(page.visits[49].visited_at, "2027-01-01T00:00:00.123Z");
  assert.equal(page.visits.length, 50);
  assert.equal(page.next_after, rows[49].id);
  assert.deepEqual(Object.keys(page.visits[0]).sort(), ["id", "label", "site_name", "visited_at"]);
  assert.equal(validVisitPage(page, shiftId, after), true);
  assert.equal(validVisitPage({ ...page, next_after: rows[50].id }, shiftId, after), false);
  assert.equal(validVisitPage(page, shiftId, rows[0].id), false);
  assert.equal(validVisitPage({ visits: page.visits }, shiftId, null), false);
  assert.equal(validVisitPage({ visits: page.visits }, null, null), true);
  const extra = { ...page.visits[0], id: rows[50].id };
  assert.equal(validVisitPage({ ...page, visits: [...page.visits, extra], next_after: null }, shiftId, after), false);
  assert.equal((await read(rows.slice(0, 50))).next_after, null);
});

const visit = {
  id: "60544f66-041c-4ac1-a05d-000000000001", label: "Entrée", site_name: "Est",
  visited_at: "2026-11-01T06:30:00.123Z"
};
const earlier = "60544f66-041c-4ac1-a05d-000000000002";
const page = { shiftId, after, visits: [visit], next_after: null };

test("legacy and scoped responses require exactly their own fields and the requested identifiers", () => {
  const legacy = { visits: page.visits };
  assert.ok(validVisitPage(legacy, null, null));
  assert.ok(validVisitPage({ ...page, after: null }, shiftId, null));
  assert.equal(validVisitPage(page, null, null), false);
  assert.equal(validVisitPage(legacy, shiftId, after), false);
  for (const extra of [{ shiftId }, { after: null }, { next_after: null }, { agent_sub: "private" }]) {
    assert.equal(validVisitPage({ ...legacy, ...extra }, null, null), false);
  }
  for (const key of Object.keys(page)) {
    const partial = { ...page };
    delete partial[key];
    assert.equal(validVisitPage(partial, shiftId, after), false);
  }
  for (const change of [{ shiftId: earlier }, { shiftId: shiftId.toUpperCase() }, { after: earlier },
    { after: after.toUpperCase() }, { after: null }, { next_after: visit.id }, { tenant_id: "private" }]) {
    assert.equal(validVisitPage({ ...page, ...change }, shiftId, after), false);
  }
});

test("prior page anchors and visits cannot repeat under different UUID casing", () => {
  const path = [null, earlier, after];
  assert.ok(validVisitPage(page, shiftId, after, path));
  for (const invalid of [[null, earlier], [null, earlier, earlier.toUpperCase(), after], [null, "bad", after]]) {
    assert.equal(validVisitPage(page, shiftId, after, invalid), false);
  }
  for (const id of [earlier.toUpperCase(), after.toUpperCase(), visit.id.toUpperCase()]) {
    const visits = [visit, { ...visit, id }];
    assert.equal(validVisitPage({ ...page, visits }, shiftId, after, path), false);
  }
});

test("both views require public nonblank fields and descending UTC instants, allowing ties", () => {
  function check(visits, expected) {
    assert.equal(validVisitPage({ ...page, visits }, shiftId, after), expected);
    assert.equal(validVisitPage({ visits }, null, null), expected);
  }
  const firstHour = { ...visit, id: earlier, visited_at: "2026-11-01T05:30:00.123Z" };
  check([visit, firstHour], true);
  check([firstHour, visit], false);
  check([visit, { ...visit, id: earlier }], true);
  for (const change of [{ agent_sub: "private" }, { label: "" }, { site_name: "   " }, { id: "bad" },
    { visited_at: "2026-11-01T06:30:00Z" }, { visited_at: "2026-11-01T01:30:00.123-05:00" },
    { visited_at: "2026-11-31T06:30:00.123Z" }, { visited_at: new Date(visit.visited_at) }]) {
    check([{ ...visit, ...change }], false);
  }
});
