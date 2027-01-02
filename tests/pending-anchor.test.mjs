import test from "node:test";
import assert from "node:assert/strict";
import { startPendingRead } from "../lib/pending-read.mjs";
import { pendingPage } from "../lib/pending-reports.mjs";

const cursor = "285042dd-72d4-4036-986b-df3c88bc0bbe";
const filters = { day: "2027-01-01", category: "access" };
const incident = {
  id: "649dafaf-9e52-4448-abc8-1e41bd850a36", category: "access",
  created_at: "2027-01-02T02:00:00.000Z", summary: "Observation interne pour le contrôle."
};
const empty = pendingPage([], cursor, filters);
const unavailable = { kind: "unavailable" };

async function read(page, anchor, requested = cursor) {
  const headers = new Headers();
  if (anchor !== undefined) headers.set("X-Pending-Anchor", anchor);
  const calls = [];
  const { result } = startPendingRead(requested, filters, (url, options) => {
    calls.push([options.method, new URL(url, "https://fixture.invalid").searchParams.get("cursor")]);
    return Response.json(page, { headers });
  });
  const outcome = await result;
  assert.deepEqual(calls, [["GET", requested]]);
  return outcome;
}

test("an empty continuation distinguishes an exhausted list from a missing anchor", async () => {
  assert.deepEqual(await read(empty, "valid"), { kind: "ready", page: empty });
  assert.deepEqual(await read(empty, "missing"), { kind: "missing" });
  for (const value of [undefined, "", "VALID", "other", "valid, valid", "valid, missing", "missing, missing"]) {
    assert.deepEqual(await read(empty, value), unavailable);
  }
});

test("a nonempty continuation accepts a valid or omitted anchor without a second request", async () => {
  const page = pendingPage([incident], cursor, filters);
  for (const value of [undefined, "valid"]) {
    assert.deepEqual(await read(page, value), { kind: "ready", page });
  }
  for (const value of ["missing", "other", "valid, missing"]) {
    assert.deepEqual(await read(page, value), unavailable);
  }
});

test("a first page has no anchor even when the list is empty", async () => {
  for (const rows of [[], [incident]]) {
    const page = pendingPage(rows, null, filters);
    assert.deepEqual(await read(page, undefined, null), { kind: "ready", page });
    for (const value of ["", "valid", "missing"]) assert.deepEqual(await read(page, value, null), unavailable);
  }
});

test("anchor metadata cannot override a crossed selection or malformed page", async () => {
  for (const patch of [
    { cursor: incident.id }, { cursor: null }, { day: "2027-01-02" }, { category: "medical" },
    { incidents: null }, { incidents: [null] }, { nextCursor: incident.id }, { extra: true }
  ]) {
    for (const value of ["valid", "missing"]) {
      assert.deepEqual(await read({ ...empty, ...patch }, value), unavailable);
    }
  }
});
