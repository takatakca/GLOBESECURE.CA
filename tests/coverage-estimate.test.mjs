import test from "node:test";
import assert from "node:assert/strict";
import { estimateCoverage, estimateSchedule, maxSchedules, coverageHours } from "../lib/coverage-estimate.mjs";
import { coverageCopy } from "../lib/coverage-copy.mjs";

const single = { periods: "1", people: "1", minimum: "0.25" };

test("localized totals show an exact duration or both ends of the requested interval", () => {
  const range = estimateCoverage({ ...single, maximum: "1.50" });
  const example = estimateCoverage({ periods: "3", people: "2", minimum: "4", maximum: "" });
  for (const lang of ["fr", "en", "es"]) {
    const copy = coverageCopy[lang];
    assert.equal(coverageHours(example, lang), "24 h");
    assert.equal(coverageHours(range, lang), lang === "en" ? "0.25 h – 1.5 h" : "0,25 h – 1,5 h");
    assert.ok(copy.example.includes("3 × 2 × 4 = 24"));
    for (const label of ["title", "note", "formula", "periods", "people", "minimum", "maximum",
      "hint", "calculate", "total", "count", "duration", "order", "schedules", "schedule",
      "add", "remove", "limit", "subtotal"]) assert.ok(copy[label].trim());
  }
});

test("coverage totals include every person and period and return only whole minutes", () => {
  assert.deepEqual(estimateCoverage({
    periods: " 000003 ", people: " 04 ", minimum: " 7,25 ", maximum: " 8.5 "
  }), { minMinutes: 5220, maxMinutes: 6120 });
  assert.deepEqual(estimateCoverage({
    periods: "999999", people: "999999", minimum: "0,25", maximum: "24.00"
  }), { minMinutes: 14_999_970_000_015, maxMinutes: 1_439_997_120_001_440 });
});

test("missing, blank and equal maxima keep the same coverage at both ends", () => {
  assert.deepEqual(estimateCoverage(single), { minMinutes: 15, maxMinutes: 15 });
  for (const [minimum, maximum, minutes] of [
    ["0,5", "", 30], ["0.75", "   ", 45], ["1.00", "1", 60],
    ["2,50", "2.5", 150], ["23.75", "23,75", 1425], ["24", "24,00", 1440]
  ]) {
    assert.deepEqual(estimateCoverage({ ...single, minimum, maximum }),
      { minMinutes: minutes, maxMinutes: minutes });
  }
});

test("counts require one to six digits and a value greater than zero", () => {
  for (const field of ["periods", "people"]) {
    for (const value of ["", "  ", "0", "000000", "0000001", "1000000", "-1", "+1", "1.0", "2,5",
      "1e2", "1 2", "3x", 2, null, ["2"]]) {
      assert.deepEqual(estimateCoverage({ ...single, [field]: value }), { field, reason: "count" });
    }
  }
});

test("both duration fields require quarter hours from 15 minutes to 24 hours", () => {
  for (const field of ["minimum", "maximum"]) {
    for (const value of ["0", "0.24", "0,26", "1.1", "1,60", "23.99", "24.25", "25", "-1", "+1",
      ".25", ",50", "1.", "1,", "1.250", "1,000", "1.2.5", "1 2", "1:30", "2h", "1e1", 1, ["1"]]) {
      assert.deepEqual(estimateCoverage({ ...single, [field]: value }), { field, reason: "duration" });
    }
  }
  for (const minimum of ["", "   "]) {
    assert.deepEqual(estimateCoverage({ ...single, minimum }), { field: "minimum", reason: "duration" });
  }
});

test("duration order compares numeric minutes across decimal conventions", () => {
  assert.deepEqual(estimateCoverage({ ...single, minimum: "9,75", maximum: "10" }),
    { minMinutes: 585, maxMinutes: 600 });
  assert.deepEqual(estimateCoverage({ ...single, minimum: "10", maximum: "9.75" }),
    { field: "maximum", reason: "order" });
});

test("a schedule preserves each row and sums fixed and variable person-hours before formatting", () => {
  const rows = Object.freeze([
    Object.freeze({ ...single }),
    Object.freeze({ periods: "02", people: "2", minimum: " 1,50 ", maximum: "2.25" }),
    Object.freeze({ periods: "3", people: "1", minimum: "0.5", maximum: "1,00" })
  ]);
  const result = estimateSchedule(rows);
  assert.deepEqual(result, {
    rows: [
      { minMinutes: 15, maxMinutes: 15 },
      { minMinutes: 360, maxMinutes: 540 },
      { minMinutes: 90, maxMinutes: 180 }
    ],
    minMinutes: 465, maxMinutes: 735
  });
  assert.equal(coverageHours(result, "en"), "7.75 h – 12.25 h");
  for (const lang of ["fr", "es"]) assert.equal(coverageHours(result, lang), "7,75 h – 12,25 h");
});

test("one through six schedules retain exact whole minutes at the highest input limits", () => {
  assert.equal(maxSchedules, 6);
  const row = { periods: "999999", people: "999999", minimum: "24", maximum: " " };
  const perRow = { minMinutes: 1_439_997_120_001_440, maxMinutes: 1_439_997_120_001_440 };
  assert.deepEqual(estimateSchedule([row]), { rows: [perRow], ...perRow });
  const result = estimateSchedule(Array.from({ length: 6 }, () => ({ ...row })));
  assert.deepEqual(result, {
    rows: Array(6).fill(perRow), minMinutes: 8_639_982_720_008_640, maxMinutes: 8_639_982_720_008_640
  });
  assert.ok(Number.isSafeInteger(result.maxMinutes));
});

test("only the first invalid row is reported and a correction recalculates every total", () => {
  const rows = [{ ...single }, { ...single, people: "0" }, { ...single, minimum: "1,25", maximum: "1" }];
  assert.deepEqual(estimateSchedule(rows), { index: 1, field: "people", reason: "count" });
  rows[1].people = "2";
  assert.deepEqual(estimateSchedule(rows), { index: 2, field: "maximum", reason: "order" });
  rows[2].maximum = "1.3";
  assert.deepEqual(estimateSchedule(rows), { index: 2, field: "maximum", reason: "duration" });
  rows[2].maximum = "1.5";
  assert.deepEqual(estimateSchedule(rows), { rows: rows.map(estimateCoverage), minMinutes: 120, maxMinutes: 135 });
});

test("invalid schedule containers, holes and malformed rows cannot yield partial totals", () => {
  for (const value of [undefined, null, single, "rows", { 0: single, length: 1 }, [], Array(7).fill(single),
    [single, , single], [single, undefined], [single, null], [single, []], [single, "row"], [single, 1]]) {
    assert.equal(estimateSchedule(value), null);
  }
});

test("removing the middle schedule preserves unaffected subtotals in display order", () => {
  const weekday = { periods: "5", people: "2", minimum: "8" };
  const evening = { periods: "3", people: "2", minimum: "4" };
  const weekend = { periods: "2", people: "1", minimum: "5.25", maximum: "6" };
  const original = estimateSchedule([weekday, evening, weekend]);
  assert.equal(coverageHours(original, "en"), "114.5 h – 116 h");
  const revised = estimateSchedule([weekday, weekend]);
  assert.deepEqual(revised.rows, [original.rows[0], original.rows[2]]);
  assert.equal(coverageHours(revised, "fr"), "90,5 h – 92 h");
});
