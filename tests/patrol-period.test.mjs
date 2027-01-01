import test from "node:test";
import assert from "node:assert/strict";
import { parsePatrolReportQuery, patrolReportPath } from "../lib/patrol-period.mjs";

const base = "/api/supervision/patrol/schedule";
const parse = query => parsePatrolReportQuery(new URLSearchParams(query));

test("the default patrol report and CSV have no explicit date filter", () => {
  assert.equal(patrolReportPath(null), base);
  assert.equal(patrolReportPath(null, "csv"), base + "?format=csv");
  assert.deepEqual(parse(""), { format: "json", start: null, end: null });
  assert.deepEqual(parse("format=json"), parse(""));
  assert.deepEqual(parse("format=csv"), { format: "csv", start: null, end: null });
});

test("JSON and CSV use the same inclusive calendar days without time zone shifts", () => {
  for (const [start, end] of [
    ["0001-01-01", "9999-12-31"],
    ["2000-02-29", "2000-02-29"],
    ["2026-03-08", "2026-11-01"],
    ["2099-12-31", "2100-01-01"],
  ]) {
    const period = Object.freeze({ start, end });
    const path = base + "?start=" + start + "&end=" + end;
    assert.equal(patrolReportPath(period), path);
    for (const format of ["json", "csv"]) {
      const url = patrolReportPath(period, format);
      assert.equal(url, format === "csv" ? path + "&format=csv" : path);
      assert.deepEqual(parsePatrolReportQuery(new URL(url, "https://example.invalid").searchParams),
        { format, start, end });
      assert.deepEqual(parse("format=" + format + "&end=" + end + "&start=" + start), { format, start, end });
    }
  }
});

test("malformed dates and calendar overflows are rejected at either boundary", () => {
  for (const invalid of [
    "", "0000-01-01", "10000-01-01", "2026-2-04", "25-01-01", "2026-00-01", "2026-13-01",
    "2026-01-00", "2026-04-31", "1900-02-29", "2100-02-29", "2026-02-30", "2026-02-01 ",
    "2026-02-01T00:00:00Z", "2026/02/01", "2026-02-01&format=csv",
  ]) {
    for (const period of [
      { start: invalid, end: "9999-12-31" },
      { start: "0001-01-01", end: invalid },
    ]) {
      assert.equal(parse(period), null, invalid);
      assert.equal(patrolReportPath(period), null, invalid);
      assert.equal(patrolReportPath(period, "csv"), null, invalid);
    }
  }
});

test("partial, reversed or ambiguous queries never become a default report", () => {
  const dates = "start=2028-02-28&end=2028-02-29";
  for (const query of [
    "start=2028-02-28", "end=2028-02-29", "start&end", "start=2028-02-29&end=2028-02-28",
    dates + "&start=2028-02-28", dates + "&%65nd=2028-03-01", "format=csv&format=csv",
    dates + "&format=json&format=csv", "format=", "format=CSV", "format=pdf", "tenant_id=x",
    dates + "&statr=2028-02-28", "start[]=2028-02-28&end=2028-02-29",
  ]) assert.equal(parse(query), null, query);
  for (const invalid of [null, undefined, "", {}, []]) assert.equal(parsePatrolReportQuery(invalid), null);
});

test("path builder never coerces or drops invalid filters and formats", () => {
  const start = "2028-02-28";
  const end = "2028-02-29";
  for (const period of [
    undefined, false, [], "", {}, { start }, { end }, { start: null, end: null },
    { start: [start], end }, { start, end: [end] }, { start: end, end: start },
  ]) {
    assert.equal(patrolReportPath(period), null);
    assert.equal(patrolReportPath(period, "csv"), null);
  }
  for (const format of [null, "", "CSV", ["csv"], "pdf", "csv&start=2028-02-29"]) {
    assert.equal(patrolReportPath(null, format), null);
    assert.equal(patrolReportPath({ start, end }, format), null);
  }
});
