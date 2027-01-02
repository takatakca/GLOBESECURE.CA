import assert from "node:assert/strict";
import test from "node:test";
import { loadReportDocument, loadReportPage } from "../lib/load-report-page.mjs";
import { validReportIndex, validReportPage } from "../lib/report-page.mjs";

const title = {
  id: "75478baa-27ed-4c34-82b3-0ed1a20bfe3c", title: "Bilan du matin",
  published_at: "2026-11-01T06:30:00.000Z"
};
const report = { ...title, body: "Visite de contrôle terminée avant l’ouverture.\n\nAccès confirmé." };
const page = item => ({ reports: [item], next_after: null });
const query = { term: "", from: "", to: "", path: [null] };
const read = response => loadReportDocument(title, new AbortController().signal, () => response);

test("index requires title metadata only, the historical route retains the full projection", async () => {
  assert.equal(validReportIndex(page(title), [null]), true);
  assert.equal(validReportPage(page(title), [null]), false);
  assert.equal(validReportPage(page(report), [null]), true);
  for (const item of [report, { ...title, reviewer_sub: "private" }, { ...title, body: undefined },
    { ...title, title: "bad" }, { ...title, published_at: "invalid" }]) {
    assert.equal(validReportIndex(page(item), [null]), false);
  }
  const calls = [];
  const result = await loadReportPage(query, new AbortController().signal, url => {
    calls.push(url);
    return Response.json(page(title), { headers: { "X-Report-Filters": "none" } });
  });
  assert.deepEqual(calls, ["/api/client/reports/index"]);
  assert.deepEqual(result, { page: page(title) });
});

test("one explicit read sends only the publication id outside of the URL", async () => {
  const calls = [];
  const result = await loadReportDocument(title, new AbortController().signal, (url, { signal, ...options }) => {
    assert.equal(signal.aborted, false);
    calls.push({ url, ...options });
    return Response.json({ report });
  });
  assert.deepEqual(result, { body: report.body });
  assert.deepEqual(calls, [{
    url: "/api/client/reports/document", method: "GET", mode: "same-origin", credentials: "same-origin",
    redirect: "error", cache: "no-store", headers: { "X-Report-Id": title.id }
  }]);
  const invalid = await loadReportDocument(report, new AbortController().signal, () => calls.push("unexpected"));
  assert.ok(invalid.error);
  assert.equal(calls.length, 1);
});

test("only 401 and 403 flag lost document access and partial reports are never decoded", async () => {
  for (const [status, range] of [[401], [403], [404], [503], [200, ""], [200, "bytes 0-14/80"]]) {
    const response = Response.json({ report }, { status });
    if (range !== undefined) response.headers.set("Content-Range", range);
    let calls = 0;
    const result = await loadReportDocument(title, new AbortController().signal, () => {
      calls++;
      return response;
    });
    assert.equal(calls, 1);
    assert.equal(response.bodyUsed, false);
    assert.match(result.error, /\S/);
    assert.doesNotMatch(result.error, /Bilan du matin|Visite de contrôle/);
    assert.deepEqual(result, status === 401 || status === 403
      ? { accessDenied: true, error: result.error } : { error: result.error });
  }
});

test("a changed, malformed or unrelated report never supplies text", async () => {
  for (const change of [
    { id: "66b65be5-a5fd-407a-b196-38feae698e1f" }, { title: "Autre rapport" },
    { published_at: "2026-11-01T05:30:00.000Z" }, { body: "short" },
    { body: "a".repeat(5001) }, { incident_id: title.id }
  ]) {
    const result = await read(Response.json({ report: { ...report, ...change } }));
    assert.deepEqual(Object.keys(result), ["error"]);
  }
  for (const response of [
    Response.json({ report, internal: "fixture" }), Response.json({ report }, { status: 206 }),
    Response.json({ report }, { status: 404 }),
    new Response(JSON.stringify({ report })), new Response("{", { headers: { "Content-Type": "application/json" } })
  ]) {
    const result = await read(response);
    assert.deepEqual(Object.keys(result), ["error"]);
    assert.doesNotMatch(result.error, /fixture|Visite de contrôle/);
  }
});

test("closing a report and a deadline both discard late bodies without reopening", async () => {
  for (const close of [true, false]) {
    const owner = new AbortController();
    const reading = Promise.withResolvers(), late = Promise.withResolvers();
    let expire, cleared = false, child, calls = 0;
    const clock = {
      setTimeout(callback, delay) { assert.equal(delay, 15000); expire = callback; return 0; },
      clearTimeout() { cleared = true; }
    };
    const pending = loadReportDocument(title, owner.signal, (_, { signal }) => {
      child = signal;
      calls++;
      return { status: 200, headers: new Headers({ "Content-Type": "application/json" }),
        json() { reading.resolve(); return late.promise; } };
    }, clock);
    await reading.promise;
    if (close) owner.abort();
    else expire();
    const outcome = await pending;
    if (close) assert.equal(outcome, null);
    else assert.match(outcome.error, /15 secondes/);
    assert.equal(cleared, true);
    assert.equal(child.aborted, true);
    late.resolve({ report });
    await late.promise;
    assert.equal(calls, 1);
  }
});
