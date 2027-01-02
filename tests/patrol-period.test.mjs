import test from "node:test";
import assert from "node:assert/strict";
import { matchesPatrolReport, parsePatrolReportQuery, patrolHours, patrolReportPath } from "../lib/patrol-period.mjs";

const base = "/api/supervision/patrol/schedule";
const parse = query => parsePatrolReportQuery(new URLSearchParams(query));

test("each Montréal hour has one UTC start even when a local clock label repeats", () => {
  for (const [day, first, count] of [
    ["2026-03-08", "2026-03-08T05:00:00Z", 23],
    ["2026-07-10", "2026-07-10T04:00:00Z", 24],
    ["2026-11-01", "2026-11-01T04:00:00Z", 25],
    ["2026-12-31", "2026-12-31T05:00:00Z", 24],
  ]) {
    const hours = patrolHours(day);
    assert.deepEqual(hours, Array.from({ length: count }, (_, i) =>
      new Date(Date.parse(first) + i * 3600000).toISOString()));
    for (const hour of hours) {
      const period = { start: day, end: day, hour };
      for (const format of ["json", "csv"]) {
        const url = new URL(patrolReportPath(period, format), "https://example.invalid");
        assert.deepEqual(parsePatrolReportQuery(url.searchParams), { ...period, format });
      }
    }
  }
  assert.deepEqual(patrolHours("2026-02-29"), []);
});

test("an hour requires an exact start in the single requested local day", () => {
  const start = "2026-11-01";
  const hour = "2026-11-01T05:00:00.000Z";
  for (const invalid of [
    "", "01:00", "2026-11-01T05:00:00Z", "2026-11-01T01:00:00.000-04:00",
    "2026-11-01T05:00:00.001Z", "2026-11-01T05:30:00.000Z",
    "2026-11-01T03:00:00.000Z", "2026-11-02T05:00:00.000Z",
  ]) {
    const period = { start, end: start, hour: invalid };
    assert.equal(parse(period), null);
    assert.equal(patrolReportPath(period, "csv"), null);
  }
  for (const value of [false, null, undefined, [hour]]) {
    assert.equal(patrolReportPath({ start, end: start, hour: value }), null);
  }
  assert.equal(parse({ hour }), null);
  assert.equal(parse({ start, end: "2026-11-02", hour }), null);
  assert.equal(parse([["start", start], ["end", start], ["hour", hour], ["hour", hour]]), null);
});

test("the displayed hour excludes its end and never accepts the other 1 a.m. report", () => {
  const period = { start: "2026-11-01", end: "2026-11-01", hour: "2026-11-01T05:00:00.000Z" };
  const next = { ...period, hour: "2026-11-01T06:00:00.000Z" };
  const plans = [{ due_at: period.hour }, { due_at: "2026-11-01T05:59:59.999Z" }];
  assert.equal(matchesPatrolReport({ period, plans }, period), true);
  assert.equal(matchesPatrolReport({ period: next, plans: [] }, period), false);
  assert.equal(matchesPatrolReport({ period, plans: [{ due_at: next.hour }] }, period), false);
  assert.equal(matchesPatrolReport({ period, plans: Array(201).fill(plans[0]) }, period), false);
  assert.equal(matchesPatrolReport({ period, plans: [null] }, period), false);
  assert.equal(matchesPatrolReport({ period: null, plans: [] }, null), true);
});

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
