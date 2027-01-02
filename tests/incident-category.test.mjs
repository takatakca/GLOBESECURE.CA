import test from "node:test";
import assert from "node:assert/strict";
import { incidentParams, validShiftJournal } from "../lib/shift-incidents.mjs";
import { readIncidentJournal } from "../lib/incident-exchange.mjs";

const shiftId = "7457c0c4-ccf4-4736-ba32-4d740da963c2";
const after = "88b5ce73-d5d6-4b05-ac0a-854d124b0119";
const page = { shiftId, after, incidents: [], next_after: null };
const item = {
  id: "ccd00000-1111-8000-9000-111111111111", category: "safety",
  summary: "Une porte temporairement bloquée.", created_at: "2028-02-29T15:00:00.123Z"
};
const categories = ["access", "safety", "property", "medical", "other"];

test("a category requires a known header value and an explicit shift without changing legacy queries", () => {
  const parse = (params, category) => incidentParams(new URLSearchParams(params), category);
  assert.deepEqual(parse({}), { legacy: true });
  assert.deepEqual(parse({ shiftId }), { shiftId, after: null });
  assert.deepEqual(parse({ shiftId, after }), { shiftId, after });
  for (const category of categories) {
    assert.deepEqual(parse({ shiftId }, category), { shiftId, after: null, category });
    assert.deepEqual(parse({ shiftId, after }, category), { shiftId, after, category });
    assert.equal(parse({}, category), null);
    assert.equal(parse({ after }, category), null);
    assert.equal(parse({ shiftId, category }), null);
    assert.equal(parse({ shiftId, category }, category), null);
  }
});

test("invalid and combined categories cannot initiate a read or validate an empty page", async () => {
  let calls = 0;
  for (const category of [null, "", "all", "Safety", " safety", "safety ", "safety, safety", ["safety"], 1]) {
    assert.equal(incidentParams(new URLSearchParams({ shiftId }), category), null);
    assert.equal(validShiftJournal({ ...page, category }, shiftId, [after], category), false);
    const result = await readIncidentJournal(shiftId, [after], {
      category, request() { calls++; return Response.json(page); }
    });
    assert.equal(result, "unknown");
  }
  assert.equal(calls, 0);
});

test("the category must agree with both the page and every incident", () => {
  const other = { ...item, id: "ffe00000-1111-8000-9000-111111111111", category: "medical" };
  const mixed = { ...page, incidents: [item, other] };
  assert.equal(validShiftJournal(mixed, shiftId, [after]), true);
  assert.equal(validShiftJournal({ ...mixed, category: "safety" }, shiftId, [after], "safety"), false);
  for (const category of categories) {
    const filtered = { ...page, category, incidents: [{ ...item, category }] };
    assert.equal(validShiftJournal(filtered, shiftId, [after], category), true);
    assert.equal(validShiftJournal(filtered, shiftId, [after]), false);
    assert.equal(validShiftJournal(page, shiftId, [after], category), false);
    assert.equal(validShiftJournal({ ...page, category }, shiftId, [after], category), true);
  }
});

test("only the header carries the requested category and every response must echo the same scope", async () => {
  for (const [status, data, outcome] of [
    [200, page, null],
    [409, { shiftId, after, code: "INCIDENT_SHIFT_CHANGED" }, "shift"],
    [404, { shiftId, after, code: "INCIDENT_PAGE_MISSING" }, "missing"]
  ]) {
    for (const [category, echo] of [
      [undefined, undefined], ["safety", "safety"], ["safety", undefined],
      ["safety", "medical"], [undefined, "safety"]
    ]) {
      const response = echo === undefined ? data : { ...data, category: echo };
      const calls = [];
      const result = await readIncidentJournal(shiftId, [after], {
        category,
        request(url, options) {
          calls.push({ url, headers: new Headers(options.headers) });
          return Response.json(response, { status });
        }
      });
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, "/api/agent/incidents?shiftId=" + shiftId + "&after=" + after);
      assert.equal(calls[0].headers.get("X-Incident-Category"), category ?? null);
      assert.deepEqual(result, category === echo ? (outcome ?? response) : "unknown");
    }
  }
});
