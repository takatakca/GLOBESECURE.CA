import test from "node:test";
import assert from "node:assert/strict";
import { publicationLabel, reportTarget } from "../lib/report-reader.mjs";

const keys = ["ArrowUp", "ArrowDown", "Home", "End"];

test("arrow keys wrap within the current report page and Home and End reach its edges", () => {
  for (const [index, count, targets] of [
    [0, 1, [0, 0, 0, 0]],
    [0, 3, [2, 1, 0, 2]],
    [1, 3, [0, 2, 0, 2]],
    [2, 3, [1, 0, 0, 2]],
    [0, 100, [99, 1, 0, 99]],
    [99, 100, [98, 0, 0, 99]]
  ]) assert.deepEqual(keys.map(key => reportTarget(key, index, count)), targets);
});

test("unrelated keys and invalid page positions leave focus alone", () => {
  for (const key of ["Tab", "Enter", " ", "ArrowLeft", "ArrowRight", "PageDown", "home", null]) {
    assert.equal(reportTarget(key, 1, 3), null);
  }
  for (const key of keys) {
    for (const index of [-1, 3, 1.5, NaN, "1", null]) assert.equal(reportTarget(key, index, 3), null);
    for (const count of [-1, 0, 101, 2.5, Infinity, "3", null]) assert.equal(reportTarget(key, 0, count), null);
  }
});

const montreal = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "long", day: "numeric",
  hour: "2-digit", minute: "2-digit", timeZoneName: "short"
});

function label(utc) {
  const result = publicationLabel(utc);
  assert.equal(result, montreal.format(new Date(utc)), utc);
  return result;
}

test("Montréal publication labels skip the spring gap and distinguish the repeated autumn hour", () => {
  assert.match(label("2026-03-08T06:59:59.999Z"), /01\D+59/);
  assert.match(label("2026-03-08T07:00:00.000Z"), /03\D+00/);
  assert.notEqual(label("2026-11-01T05:30:00.000Z"), label("2026-11-01T06:30:00.000Z"));
});

test("the publication year changes at Montréal midnight", () => {
  assert.match(label("2027-01-01T04:59:59.999Z"), /2026/);
  assert.match(label("2027-01-01T05:00:00.000Z"), /2027/);
});
