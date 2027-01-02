import test from "node:test";
import assert from "node:assert/strict";
import { parseDirectoryQuery } from "../lib/patrol-directory.mjs";
import { formatVisitTime, loadPatrolVisits, validPatrolVisitPage, validVisitDay, visitDay } from "../lib/patrol-visit-page.mjs";

const id = n => "df32461b-62fa-4a71-9e8c-" + String(n).padStart(12, "0");
const siteId = id(900);
const parse = query => parseDirectoryQuery(new URLSearchParams(query));
const page = (...times) => ({
  visits: times.map((visited_at, n) => ({
    id: id(n), agent_sub: "agent", site_id: siteId, site_name: "Site test", label: "Entrée", visited_at,
  })),
  next_after: null,
});

test("a visit day must be a real, zero-padded Gregorian date", () => {
  for (const day of ["0001-01-01", "0096-02-29", "2000-02-29", "2028-02-29", "9999-12-31"]) {
    assert.equal(validVisitDay(day), true, day);
  }
  for (const day of [
    undefined, null, 20261101, ["2026-11-01"], "", "0000-12-31", "10000-01-01", "1900-02-29",
    "2026-02-29", "2026-04-31", "2026-13-01", "2026-01-00", "2026-1-01", "2026-01-1",
    " 2026-01-01", "2026-01-01 ", "2026-01-01T00:00:00Z",
  ]) assert.equal(validVisitDay(day), false, String(day));
});

test("only the visits view accepts a single optional day alongside site and cursor", () => {
  const view = "visits", after = id(100), day = "2026-11-01";
  assert.deepEqual(parse({ view, day }), { view, day, siteId: null, after: null });
  assert.deepEqual(parse({ day, after, siteId, view }), { view, day, siteId, after });
  assert.deepEqual(parse({ view, siteId, after }), { view, siteId, after });
  assert.deepEqual(parse(""), { siteId: null, after: null });
  for (const bad of [
    { day }, { siteId, day }, { view: "assignments", day }, { view: "points", day },
    { view, day: "" }, { view, day: "2026-11-31" }, { view, day: "2026-11-01 " },
    "view=visits&day", "view=visits&day=2026-11-01&%64ay=2026-11-01",
  ]) assert.equal(parse(bad), null);
});

for (const [day, previousDay, hours, start, end] of [
  ["2026-03-08", "2026-03-07", 23, "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"],
  ["2026-11-01", "2026-10-31", 25, "2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z"],
]) {
  test("the " + hours + "-hour Montréal day includes exactly its local midnight interval", () => {
    const scope = { siteId: "", seenIds: [], day };
    const prior = new Date(Date.parse(start) - 1).toISOString();
    const last = new Date(Date.parse(end) - 1).toISOString();
    assert.equal(visitDay(prior), previousDay);
    assert.equal(visitDay(start), day);
    assert.equal(visitDay(last), day);
    assert.equal(visitDay(end), end.slice(0, 10));
    assert.equal(validPatrolVisitPage(page(last, start), scope), true);
    assert.equal(validPatrolVisitPage(page(start, prior), scope), false);
    assert.equal(validPatrolVisitPage(page(end, last), scope), false);
    assert.equal(validPatrolVisitPage(page(start), { ...scope, seenIds: [id(8)], before: last }), true);
    assert.equal(validPatrolVisitPage(page(start), { ...scope, seenIds: [id(8)], before: end }), false);
    assert.equal(validPatrolVisitPage(page(end, last), { siteId: "", seenIds: [] }), true);
  });
}

test("both autumn 01:30 visits belong to the same day and display distinct UTC offsets", () => {
  const first = "2026-11-01T05:30:00.000Z", second = "2026-11-01T06:30:00.000Z";
  const data = page(second, first);
  assert.equal(validPatrolVisitPage(data, { siteId, seenIds: [], day: "2026-11-01" }), true);
  assert.equal(validPatrolVisitPage(data, { siteId, seenIds: [], day: "2026-11-02" }), false);
  assert.equal(validPatrolVisitPage(page(), { siteId, seenIds: [], day: "2026-02-29" }), false);
  assert.notEqual(formatVisitTime(first), formatVisitTime(second));
  assert.match(formatVisitTime(first), /(?:UTC|GMT)\s*[-−]0?4(?::00)?/);
  assert.match(formatVisitTime(second), /(?:UTC|GMT)\s*[-−]0?5(?::00)?/);
});

test("the selected day follows the site through paging and a stale day never publishes rows", async () => {
  const after = id(105);
  const scope = { siteId, day: "2026-11-01", seenIds: [after], before: "2026-11-01T06:30:00.000Z" };
  const signal = new AbortController().signal;
  const calls = [];
  let data = page("2026-11-01T05:30:00.000Z");
  const request = async url => {
    calls.push(url);
    return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  };
  assert.deepEqual(await loadPatrolVisits(scope, signal, { request }), { kind: "ready", page: data });
  assert.equal(calls[0], "/api/supervision/patrol?view=visits&siteId=" + siteId + "&day=2026-11-01&after=" + after);
  data = page("2026-11-01T03:59:59.999Z");
  assert.deepEqual(await loadPatrolVisits(scope, signal, { request }), { kind: "unavailable" });
  for (const day of ["2026-11-02", "2026-11-31"]) {
    assert.deepEqual(await loadPatrolVisits({ ...scope, day }, signal, { request }), { kind: "unavailable" });
  }
  assert.equal(calls.length, 2);
});
