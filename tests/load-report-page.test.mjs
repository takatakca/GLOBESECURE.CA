import test from "node:test";
import assert from "node:assert/strict";
import { loadReportPage } from "../lib/load-report-page.mjs";

const after = "75478baa-27ed-4c34-82b3-0ed1a20bfe3c";
const query = { term: "Bilan été", from: "2027-01-01", to: "2027-01-02", path: [null, after] };
const page = { reports: [], next_after: null };
const headers = { "X-Report-Filters": "title+period", "Content-Type": "application/json" };
const run = (request, selection = query) => loadReportPage(selection, new AbortController().signal, request);

test("only the cursor goes in the URL and every filter mode must be confirmed", async () => {
  const observed = [];
  const outcome = await run((url, options) => {
    observed.push({ url, options });
    return Response.json(page, { headers });
  });
  assert.deepEqual(outcome, { page });
  assert.equal(observed.length, 1);
  const [{ url, options }] = observed;
  assert.equal(url, "/api/client/reports/index?after=" + after);
  assert.equal(options.method, "GET");
  assert.deepEqual(options.headers, {
    "X-Report-Title": encodeURIComponent(query.term), "X-Report-From": query.from, "X-Report-To": query.to
  });
  assert.equal(options.cache, "no-store");
  assert.equal(options.mode, "same-origin");
  assert.equal(options.redirect, "error");
  assert.equal(options.credentials, "same-origin");
  const first = { term: "", from: "", to: "", path: [null] };
  assert.deepEqual(await run(() => Response.json(page, { headers: { "X-Report-Filters": "none" } }), first), { page });
  for (const selection of [query, first]) {
    for (const ack of [{}, { "X-Report-Filters": "title" }]) {
      assert.match((await run(() => Response.json(page, { headers: ack }), selection)).error, /filtres/);
    }
  }
});

test("only 401 and 403 flag lost archive access and partial indexes are never decoded", async () => {
  for (const [status, range] of [[401], [403], [404], [503], [200, ""], [200, "bytes 0-14/80"]]) {
    const response = Response.json(status === 200 ? page : { error: "internal" }, { status, headers });
    if (range !== undefined) response.headers.set("Content-Range", range);
    let calls = 0;
    const result = await run(() => { calls++; return response; });
    assert.equal(calls, 1);
    assert.equal(response.bodyUsed, false);
    assert.match(result.error, /\S/);
    assert.doesNotMatch(result.error, /internal/);
    assert.deepEqual(result, status === 401 || status === 403
      ? { accessDenied: true, error: result.error } : { error: result.error });
  }
});

test("partial, malformed and refused responses never provide reports or upstream messages", async () => {
  for (const response of [new Response("{", { headers }), Response.json({ reports: [] }, { headers }),
    Response.json(page, { status: 206, headers }),
    Response.json({ error: { description: "internal" } }, { status: 503 })]) {
    const outcome = await run(() => response);
    assert.deepEqual(Object.keys(outcome), ["error"]);
    assert.doesNotMatch(outcome.error, /internal/);
  }
  assert.match((await run(() => new Response(null, { status: 404 }))).error, /première page/);
});

test("deadline and superseded searches stop waiting for either headers or JSON without retry", async () => {
  for (const stage of ["headers", "json"]) {
    for (const superseded of [true, false]) {
      const search = new AbortController();
      let expire, cleared, transport, calls = 0, reading = false;
      const clock = {
        setTimeout(callback, delay) { expire = callback; return delay; },
        clearTimeout(id) { cleared = id; }
      };
      const stalled = new Promise(() => {});
      const result = loadReportPage(query, search.signal, (_, options) => {
        calls++;
        transport = options.signal;
        if (stage === "headers") return stalled;
        return { status: 200, headers: new Headers(headers), json() { reading = true; return stalled; } };
      }, clock);
      await Promise.resolve();
      assert.equal(reading, stage === "json");
      if (superseded) search.abort();
      else expire();
      const outcome = await result;
      if (superseded) assert.equal(outcome, null);
      else assert.match(outcome.error, /15 secondes/);
      assert.equal(cleared, 15000);
      assert.equal(transport.aborted, true);
      assert.equal(calls, 1);
    }
  }
});
