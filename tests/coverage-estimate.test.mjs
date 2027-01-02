import test from "node:test";
import assert from "node:assert/strict";
import { estimateCoverage, coverageHours } from "../lib/coverage-estimate.mjs";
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
      "hint", "calculate", "total", "count", "duration", "order"]) assert.ok(copy[label].trim());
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
