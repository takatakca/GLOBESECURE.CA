import test from "node:test";
import assert from "node:assert/strict";
import { visibleReading } from "../lib/supervision-reading.mjs";
import { activeShiftParams, activeShiftSnapshot } from "../lib/active-shifts.mjs";

const start = "2027-01-01T11:00:00.000Z";
const checked = "2027-01-01T12:00:00.000Z";
const row = { latitude: 0, longitude: -0.12348, accuracy_m: 0, started_at: start, recorded_at: start };

const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const shifts = Array.from({ length: 200 }, (_, i) => ({ ...row, id: id(i), agent_sub: "person-0123456789" }));
const page = { shifts, checkedAt: checked, incidents: [], next_after: id(199) };

test("the supervisor can provide one shift cursor and cannot choose the organization or limit", () => {
  const parse = raw => activeShiftParams(new URLSearchParams(raw));
  assert.deepEqual(parse(""), { after: null });
  assert.deepEqual(parse("after=" + id(5)), { after: id(5) });
  for (const bad of ["after=", "after=no", "after=" + id(5) + "&after=" + id(5), "limit=500", "tenant=t"])
    assert.equal(parse(bad), null);
});

test("the display retains only current rounded readings and a forward cursor", () => {
  const result = activeShiftSnapshot(page, []);
  assert.equal(result.next, page.next_after);
  assert.deepEqual(result.shifts[0], {
    id: id(0), agent: "person-01234", started: start, reading: visibleReading(row, checked)
  });
  const hidden = { ...shifts[0], id: id(200), latitude: null, longitude: null, accuracy_m: null, recorded_at: null };
  const last = activeShiftSnapshot({ ...page, next_after: null, shifts: [hidden] }, [id(199)]);
  assert.equal(last.shifts[0].reading, null);
  assert.equal(last.next, null);
  assert.equal(activeShiftSnapshot(page, [id(199)]), null);
  for (const bad of [{ next_after: id(12) }, { next_after: undefined }, { checkedAt: "bad" },
    { shifts: shifts.slice(1) }, { shifts: [...shifts, hidden] },
    { shifts: [shifts[1], ...shifts.slice(1)] }, { shifts: [null], next_after: null },
    { shifts: [shifts[1], { ...shifts[2], started_at: checked }], next_after: null }])
    assert.equal(activeShiftSnapshot({ ...page, ...bad }, []), null);
});

test("zero coordinates and a reading at clock-in are valid", () => {
  assert.deepEqual(visibleReading(row, checked), { coordinates: "0.0000, -0.1235", time: start });
  assert.equal(visibleReading({ ...row, recorded_at: checked }, checked)?.time, checked);
});

test("missing or malformed location fields also hide the reading time", () => {
  for (const key of ["latitude","longitude","accuracy_m","recorded_at","started_at"]) {
    assert.equal(visibleReading({ ...row, [key]: null }, checked), null);
  }
  for (const patch of [{ latitude: "0" }, { latitude: 91 }, { longitude: Infinity }, { accuracy_m: -1 },
    { recorded_at: "2027-01-01T10:59:59Z" }, { recorded_at: "2027-01-01T12:00:01Z" }]) {
    assert.equal(visibleReading({ ...row, ...patch }, checked), null);
  }
  assert.equal(visibleReading(row, "invalid"), null);
});
