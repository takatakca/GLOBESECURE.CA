import test from "node:test";
import assert from "node:assert/strict";
import { fetchDirectoryPage } from "../lib/site-directory.mjs";
import { fetchSiteReview } from "../lib/site-review.mjs";
import { fetchAssignmentReview } from "../lib/assignment-review.mjs";
import { fetchAssignmentHistory } from "../lib/assignment-history.mjs";

const id = "123e4567-e89b-42d3-a456-426614174001";
const query = { page: 1, revision: null };
const empty = { assignment_id: id, page: 1, revision: "0", events: [], has_more: false };
const directory = { path: [null], selected: null, search: "" };
const history = (signal, request) => fetchAssignmentHistory(id, query, signal, request);

for (const [name, read] of [
  ["directory", (signal, request) => fetchDirectoryPage("active", directory, signal, request)],
  ["site review", (signal, request) => fetchSiteReview({ id }, signal, request)],
  ["assignment review", (signal, request) => fetchAssignmentReview({ id, revision: "0" }, signal, request)],
  ["assignment history", history]
]) {
  test(name + " reports only direct, current denials and never reads those bodies", async () => {
    for (const [status, redirected, cancelled, expected] of [
      [401, false, false, { denied: true }], [403, false, false, { denied: true }],
      [401, true, false, null], [403, false, true, null],
      [200, true, false, null], [200, false, true, null], [206, false, false, null]
    ]) {
      const owner = new AbortController();
      const response = Response.json({ error: "private fixture" }, { status });
      if (redirected) Object.defineProperty(response, "redirected", { value: true });
      let calls = 0;
      const result = await read(owner.signal, () => {
        calls++;
        if (cancelled) owner.abort();
        return response;
      });
      assert.deepEqual(result, expected);
      assert.equal(calls, 1);
      assert.equal(response.bodyUsed, false);
    }
    let requests = 0;
    assert.equal(await read(AbortSignal.abort(), () => { requests++; return Response.json(empty); }), null);
    assert.equal(requests, 0);
  });
}

test("history requests only the selected assignment, page and optional revision without caching", async () => {
  const { signal } = new AbortController();
  for (const [selection, expected, status] of [
    [query, { data: empty }, 200],
    [query, { missing: true }, 404],
    [{ page: 2, revision: "103" }, { stale: true }, 409]
  ]) {
    const response = Response.json(empty, { status });
    const calls = [];
    const result = await fetchAssignmentHistory(id, selection, signal, (url, options) => {
      calls.push({ url, options });
      return response;
    });
    assert.deepEqual(result, expected);
    assert.equal(calls.length, 1);
    const [{ url, options }] = calls;
    const target = new URL(url, "https://fixture.invalid");
    assert.equal(target.pathname, "/api/supervision/assignments/history");
    const params = [["id", id], ["page", String(selection.page)]];
    if (selection.revision !== null) params.push(["revision", selection.revision]);
    assert.deepEqual([...target.searchParams].sort(), params.sort());
    assert.equal(options.method ?? "GET", "GET");
    assert.equal(options.body, undefined);
    assert.equal(options.signal, signal);
    assert.equal(options.cache, "no-store");
    assert.equal(options.mode, "same-origin");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.redirect, "error");
    assert.equal(response.bodyUsed, status === 200);
  }
});

test("an invalid history page or a late JSON result cannot populate the panel", async () => {
  const owner = new AbortController();
  for (const data of [
    null, { ...empty, page: 2 }, { ...empty, revision: "1" }, { ...empty, has_more: true },
    { ...empty, assignment_id: id.slice(0, -1) + "2" },
    { ...empty, revision: "1", events: [{}] }
  ]) assert.equal(await history(owner.signal, () => Response.json(data)), null);
  assert.equal(await fetchAssignmentHistory(id, { ...query, minimumRevision: "1" },
    owner.signal, () => Response.json(empty)), null);
  const entered = Promise.withResolvers();
  const late = Promise.withResolvers();
  const response = Response.json(empty);
  response.json = () => { entered.resolve(); return late.promise; };
  const pending = history(owner.signal, () => response);
  await entered.promise;
  owner.abort();
  late.resolve(empty);
  assert.equal(await pending, null);
});
