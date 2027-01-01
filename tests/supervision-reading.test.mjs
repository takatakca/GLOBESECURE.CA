import test from "node:test";
import assert from "node:assert/strict";
import { visibleReading } from "../lib/supervision-reading.mjs";

const start = "2027-01-01T11:00:00.000Z";
const checked = "2027-01-01T12:00:00.000Z";
const row = { latitude: 0, longitude: -0.12348, accuracy_m: 0, started_at: start, recorded_at: start };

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
