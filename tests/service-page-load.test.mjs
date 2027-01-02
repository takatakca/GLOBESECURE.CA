import test from "node:test";
import { serviceJson } from "./fixtures/service-response.mjs";
import assert from "node:assert/strict";
import { canActOnServicePage, canPrepareAnother, loadServicePage } from "../lib/service-page.mjs";

const first = { status: "", path: [null] };
const after = "123e4567-e89b-42d3-a456-426614174000";
const next = { status: "closed", path: [null, after] };
const page = { requests: [], next_after: null };
const marker = "synthetic-private-value";
const client = "/api/client/requests";

function fakeClock() {
  const timers = new Map();
  return {
    setTimeout(callback, ms) { timers.set(0, { callback, ms }); return 0; },
    clearTimeout(id) { timers.delete(id); },
    expire() {
      const { callback, ms } = timers.get(0);
      assert.equal(ms, 30_000);
      callback();
    },
    get size() { return timers.size; }
  };
}

for (const endpoint of [client, "/api/supervision/requests"]) {
  test(endpoint + " requests all filters with the same continuation and no identity fields", async () => {
    const calls = [];
    const request = url => { calls.push(url); return serviceJson(page); };
    const filters = { ...next, service: "sante", day: "2028-02-29" };
    assert.deepEqual(await loadServicePage(endpoint, filters, { request }), { page });
    assert.ok((await loadServicePage(endpoint, { ...filters, service: "other" }, { request })).error);
    assert.ok((await loadServicePage(endpoint, { ...filters, day: "2028-02-30" }, { request })).error);
    assert.deepEqual(calls, [endpoint + "?timeline=1&status=closed&service=sante&day=2028-02-29&after=" + after]);
  });

  test(endpoint + " requests exactly the current filter with no automatic follow-up", async () => {
    const calls = [];
    const clock = fakeClock();
    const request = (url, options) => { calls.push([url, options]); return serviceJson(page); };
    assert.deepEqual(await loadServicePage(endpoint, next, { request, clock }), { page });
    assert.equal(calls.length, 1);
    const [[url, { signal, ...options }]] = calls;
    assert.equal(url, endpoint + "?timeline=1&status=closed&after=" + after);
    assert.deepEqual(options, {
      method: "GET", credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store"
    });
    assert.equal(signal.aborted, false);
    assert.equal(clock.size, 0);
  });

  for (const stage of ["headers", "body"]) {
    test(endpoint + " can abandon stalled " + stage + " without letting a late result replace a refresh", async () => {
      for (const reason of ["deadline", "switch"]) {
        const clock = fakeClock();
        const owner = new AbortController();
        const entered = Promise.withResolvers();
        const late = Promise.withResolvers();
        let reads = 0;
        let calls = 0;
        let active;
        const reply = {
          status: 200, headers: new Headers({ "Cache-Control": "private, no-store", "Content-Type": "application/json" }),
          json() { reads++; entered.resolve(); return late.promise; }
        };
        function request(_, { signal }) {
          calls++;
          active = signal;
          if (stage === "body") return reply;
          entered.resolve();
          return late.promise;
        }
        const pending = loadServicePage(endpoint, next, { request, clock, signal: owner.signal });
        await entered.promise;
        if (reason === "switch") owner.abort();
        else clock.expire();
        const result = await pending;
        if (reason === "switch") assert.equal(result, null);
        else assert.match(result.error, /tarde/);
        assert.equal(clock.size, 0);
        assert.equal(active.aborted, true);
        const fresh = await loadServicePage(endpoint, first, { clock, request: () => serviceJson(page) });
        late.resolve(stage === "body" ? page : reply);
        await late.promise;
        assert.equal(reads, stage === "body" ? 1 : 0);
        assert.equal(calls, 1);
        assert.deepEqual(fresh, { page });
        assert.equal(clock.size, 0);
      }
    });
  }
}

test("rejected reads keep response text private and invalid routes or filters never start", async () => {
  const clock = fakeClock();
  const owner = new AbortController();
  owner.abort();
  let calls = 0;
  const request = () => { calls++; throw new Error(marker); };
  assert.equal(await loadServicePage(client, first, { clock, request, signal: owner.signal }), null);
  assert.ok((await loadServicePage("/api/elsewhere", first, { clock, request })).error);
  assert.ok((await loadServicePage(client, { ...first, status: "unknown" }, { clock, request })).error);
  assert.equal(calls, 0);
  for (const respond of [request, () => serviceJson({ error: marker }, { status: 403 }),
    () => new Response(marker), () => serviceJson({ ...page, internal_note: marker }),
    () => new Response(marker, { headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } })]) {
    const result = await loadServicePage(client, first, { clock, request: respond });
    assert.equal(result.page, undefined);
    assert.doesNotMatch(result.error, /synthetic-private-value/);
    assert.equal(clock.size, 0);
  }
  const missing = await loadServicePage(client, next, { clock, request: () => new Response(null, { status: 404 }) });
  assert.match(missing.error, /première page/);
});

test("supervisor reads distinguish lost access from an expired continuation without decoding or retrying", async () => {
  for (const status of [401, 403, 404]) {
    for (const query of [first, next]) {
      for (const partial of [false, true]) {
        const headers = partial ? { "Content-Range": "bytes */100" } : {};
        const response = serviceJson({ error: marker }, { status, headers });
        let calls = 0;
        const result = await loadServicePage("/api/supervision/requests", query, {
          request() { calls++; return response; }
        });
        const expected = { error: result.error };
        if (status === 401 || status === 403) expected.denied = true;
        else if (query === next && !partial) expected.expired = true;
        assert.deepEqual(result, expected);
        assert.match(result.error, /\S/);
        assert.ok(!result.error.includes(marker));
        assert.equal(response.bodyUsed, false);
        assert.equal(calls, 1);
      }
    }
  }
});

test("a range cannot authorize a queue action, an empty list or cursor recovery", async () => {
  for (const endpoint of [client, "/api/supervision/requests"]) {
    for (const [status, range] of [[200, "bytes 0-29/100"], [200, ""], [206, null], [404, "bytes */100"]]) {
      const headers = new Headers({ "Cache-Control": "private, no-store", "Content-Type": "application/json" });
      if (range !== null) headers.set("CoNtEnt-RaNgE", range);
      let reads = 0, decodes = 0;
      const result = await loadServicePage(endpoint, next, { request() {
        reads++;
        return { status, headers, json() { decodes++; return page; } };
      } });
      assert.equal(reads, 1);
      assert.equal(decodes, 0);
      assert.equal(result.page, undefined);
      assert.match(result.error, /Actualisez/);
      assert.equal(canActOnServicePage(next, { ...result, query: next }), false);
    }
  }
});

test("starting a different request requires the current first page without filters", () => {
  assert.equal(canPrepareAnother(first, { query: first, page }), true);
  for (const result of [null, { query: first, error: "unavailable" }, { query: { ...first }, page }]) {
    assert.equal(canPrepareAnother(first, result), false);
  }
  for (const query of [next, { ...first, status: "submitted" }, { ...first, service: "sante" },
    { ...first, day: "2028-02-29" }, { ...next, status: "" }]) {
    assert.equal(canPrepareAnother(query, { query, page }), false);
  }
});

test("a failed read or a retired snapshot cannot authorize a write or release a pending key", async () => {
  for (const status of [401, 403, 503]) {
    const failed = await loadServicePage(client, first, {
      request: async () => serviceJson({ error: marker }, { status }),
    });
    const current = { ...failed, query: first };
    assert.ok(current.error);
    assert.doesNotMatch(current.error, /synthetic-private-value/);
    assert.equal(canActOnServicePage(first, current), false);
    assert.equal(canPrepareAnother(first, current), false);
  }
  const owner = new AbortController();
  const ready = { query: first, page, signal: owner.signal };
  assert.equal(canActOnServicePage(first, ready), true);
  assert.equal(canPrepareAnother(first, ready), true);
  assert.equal(canActOnServicePage({ ...first }, ready), false);
  assert.equal(canActOnServicePage(first, { ...ready, error: "expired" }), false);
  owner.abort();
  assert.equal(canActOnServicePage(first, ready), false);
  assert.equal(canPrepareAnother(first, ready), false);
});
