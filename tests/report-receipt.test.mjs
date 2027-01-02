import test from "node:test";
import assert from "node:assert/strict";
import { publishReviewedReport, checkReportReceipt } from "../lib/report-receipt.mjs";

const incidentId = "113e4567-e89b-42d3-a456-426614174000";
const otherId = "113e4567-e89b-42d3-a456-426614174001";
const report = {
  id: "923e4567-e89b-42d3-a456-426614174000", incident_id: incidentId, published_at: "2027-01-01T21:30:00.000Z"
};
const reviewed = { incidentId, title: "Bilan du soir", body: "La visite de contrôle de ce soir est terminée.", reviewed: true };
const created = { ok: true, report };
const conflict = { error: "Rapport déjà publié.", code: "already_published", incident_id: incidentId };
const pending = { incident_id: incidentId, published: false };
const published = { incident_id: incidentId, published: true, published_at: report.published_at };
const check = value => checkReportReceipt(incidentId, () => Response.json(value));
const post = (status, value) => publishReviewedReport(reviewed, () => Response.json(value, { status }));

test("a status check is an explicit read with only the incident header", async () => {
  const calls = [];
  const result = await checkReportReceipt(incidentId, (url, options) => {
    calls.push({ url, options });
    return Response.json(published);
  });
  assert.deepEqual(result, { kind: "exists", publishedAt: report.published_at });
  assert.equal(calls.length, 1);
  const [{ url, options }] = calls;
  assert.equal(url, "/api/supervision/reports/receipt");
  assert.equal(options.method, "GET");
  assert.equal(options.body, undefined);
  assert.deepEqual(options.headers, { "X-Report-Incident": incidentId });
  assert.equal(options.cache, "no-store");
  assert.equal(options.redirect, "error");
  assert.equal(options.mode, "same-origin");
  assert.deepEqual(await checkReportReceipt([incidentId], assert.fail), { kind: "invalid" });
});

test("only a positive creation receipt confirms the submitted draft", async () => {
  const calls = [];
  const send = async (url, options) => {
    calls.push({ url, options });
    return Response.json(created, { status: 201 });
  };
  assert.equal((await publishReviewedReport({ ...reviewed, reviewed: false }, send)).kind, "invalid");
  assert.equal((await publishReviewedReport({ ...reviewed, summary: "private" }, send)).kind, "confirmed");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/supervision/reports");
  assert.equal(calls[0].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].options.body), reviewed);
  for (const [status, expected] of [[200,"unknown"],[409,"unknown"],[403,"denied"],[503,"unknown"]]) {
    assert.equal((await post(status, created)).kind, expected);
  }
  for (const data of [null, [created], { report }, { ...created, ok: false }, { ...created, error: "unexpected" },
    { ...created, report: null }, { ...created, report: { ...report, id: undefined } },
    { ...created, report: { ...report, id: "invalid" } },
    { ...created, report: { ...report, summary: "private" } }]) {
    assert.deepEqual(await post(201, data), { kind: "unknown" });
  }
});

test("an ambiguous read cannot unlock a new attempt or report success", async () => {
  assert.deepEqual(await check(pending), { kind: "pending" });
  for (const value of [null, {}, [published], { ...pending, published: true }, { ...pending, published: "false" },
    { ...pending, extra: true }, { ...published, published: false }, { ...published, error: "unexpected" }]) {
    assert.deepEqual(await check(value), { kind: "unknown" });
  }
});

test("only a specific publication conflict identifies an existing report", async () => {
  assert.deepEqual(await post(409, conflict), { kind: "exists" });
  const empty = await publishReviewedReport(reviewed, () => new Response(null, { status: 409 }));
  assert.deepEqual(empty, { kind: "unknown" });
  for (const data of [{ error: "Conflict" }, { ...conflict, code: "conflict" }, { ...conflict, ok: true },
    { ...conflict, error: "  " }, { ...conflict, error: undefined }, { ...conflict, error: ["Conflict"] }]) {
    assert.deepEqual(await post(409, data), { kind: "unknown" });
  }
});

test("creation, conflict and both read states require the same incident UUID regardless of case", async () => {
  for (const incident_id of [incidentId.toUpperCase(), otherId, undefined, null, "invalid", [incidentId]]) {
    const matches = incident_id === incidentId.toUpperCase();
    assert.equal((await post(201, { ...created, report: { ...report, incident_id } })).kind, matches ? "confirmed" : "unknown");
    assert.equal((await post(409, { ...conflict, incident_id })).kind, matches ? "exists" : "unknown");
    assert.equal((await check({ ...pending, incident_id })).kind, matches ? "pending" : "unknown");
    assert.equal((await check({ ...published, incident_id })).kind, matches ? "exists" : "unknown");
  }
});

test("publication timestamps must be real UTC instants with millisecond precision", async () => {
  for (const published_at of [null, undefined, 123, "2027-02-29T00:00:00.000Z", "2027-01-01T21:30:00Z",
    "2027-01-01T21:30:00.00Z", "2027-01-01T21:30:00.000+00:00", "+010000-01-01T00:00:00.000Z"]) {
    assert.deepEqual(await post(201, { ...created, report: { ...report, published_at } }), { kind: "unknown" });
    assert.deepEqual(await check({ ...published, published_at }), { kind: "unknown" });
  }
});

test("in-flight edits cannot change which incident the response confirms", async () => {
  for (const status of [201, 409]) {
    for (const incident_id of [incidentId, otherId]) {
      const draft = { ...reviewed };
      const deferred = Promise.withResolvers();
      const calls = [];
      const result = publishReviewedReport(draft, (_, options) => {
        calls.push(JSON.parse(options.body));
        return deferred.promise;
      });
      draft.incidentId = otherId;
      const data = status === 201 ? { ...created, report: { ...report, incident_id } } : { ...conflict, incident_id };
      deferred.resolve(Response.json(data, { status }));
      const expected = status === 201 ? "confirmed" : "exists";
      assert.equal((await result).kind, incident_id === incidentId ? expected : "unknown");
      assert.deepEqual(calls, [reviewed]);
    }
  }
});

test("the normalized JSON may occupy exactly 12000 UTF-8 bytes but one extra byte prevents submission", async () => {
  const prefix = "界".repeat(3900) + '"\n\\'.repeat(20);
  const remaining = 12000 - Buffer.byteLength(JSON.stringify({ ...reviewed, body: prefix }));
  const body = prefix + "x".repeat(remaining);
  assert.ok(body.length + 1 <= 5000);
  const calls = [];
  const send = (_, options) => {
    calls.push(options.body);
    return Response.json(created, { status: 201 });
  };
  const draft = { ...reviewed, title: "  " + reviewed.title, body: body + "  ", summary: "internal" };
  assert.deepEqual(await publishReviewedReport(draft, send), { kind: "confirmed" });
  assert.equal(calls.length, 1);
  assert.equal(Buffer.byteLength(calls[0]), 12000);
  assert.deepEqual(JSON.parse(calls[0]), { ...reviewed, body });

  for (const oversized of [body + "x", "\u0001".repeat(2000)]) {
    assert.ok(oversized.length <= 5000);
    const input = { ...reviewed, body: oversized };
    assert.ok(Buffer.byteLength(JSON.stringify(input)) > 12000);
    assert.deepEqual(await publishReviewedReport(input, send), { kind: "oversize" });
  }
  assert.equal(calls.length, 1, "oversized drafts never reach the transport");
});

test("HTTP 413 reports an oversized draft without a retry or receipt request", async () => {
  let calls = 0;
  const result = await publishReviewedReport(reviewed, () => {
    calls++;
    return new Response(null, { status: 413 });
  });
  assert.deepEqual(result, { kind: "oversize" });
  assert.equal(calls, 1);
});

test("lost headers and stalled JSON time out once without resubmitting", async () => {
  for (const [run, input, limit] of [[publishReviewedReport, reviewed, 30000], [checkReportReceipt, incidentId, 15000]]) {
    for (const stalled of ["headers", "body"]) {
      let timer, signal, calls = 0;
      const clock = {
        setTimeout(fn, ms) { assert.equal(ms, limit); timer = fn; return 0; },
        clearTimeout(id) { assert.equal(id, 0); timer = null; }
      };
      const late = Promise.withResolvers();
      const result = run(input, (_, options) => {
        signal = options.signal;
        calls++;
        if (stalled === "headers") return late.promise;
        return { status: limit === 30000 ? 201 : 200,
          headers: new Headers({ "Content-Type": "application/json" }), json: () => late.promise };
      }, clock);
      await Promise.resolve();
      timer();
      assert.deepEqual(await result, { kind: "unknown" });
      assert.equal(signal.aborted, true);
      assert.equal(timer, null);
      const receipt = run === publishReviewedReport ? created : published;
      late.resolve(stalled === "headers" ? Response.json(receipt, { status: run === publishReviewedReport ? 201 : 200 }) : receipt);
      await Promise.resolve();
      assert.equal(calls, 1);
    }
  }
});

for (const [run, input, status, receipt] of [
  [publishReviewedReport, reviewed, 201, created],
  [checkReportReceipt, incidentId, 200, published]
]) {
  test(run.name + " respects caller cancellation before transport and while awaiting headers or JSON", async () => {
    for (const stage of ["before", "headers", "json"]) {
      const caller = new AbortController();
      const blocked = Promise.withResolvers();
      const late = Promise.withResolvers();
      const timers = new Set();
      const clock = {
        setTimeout(fn) { timers.add(fn); return fn; },
        clearTimeout(fn) { timers.delete(fn); }
      };
      const signals = [];
      const request = (_, options) => {
        signals.push(options.signal);
        if (stage === "headers") {
          blocked.resolve();
          return late.promise;
        }
        return { status, headers: new Headers({ "Content-Type": "application/json" }),
          json() { blocked.resolve(); return late.promise; } };
      };
      if (stage === "before") caller.abort();
      const result = run(input, request, clock, caller.signal);
      if (stage !== "before") {
        await blocked.promise;
        assert.equal(signals[0].aborted, false);
        caller.abort();
      }
      assert.deepEqual(await result, { kind: "unknown" });
      assert.equal(timers.size, 0);
      if (stage !== "before") {
        assert.equal(signals[0].aborted, true);
        late.resolve(stage === "headers" ? Response.json(receipt, { status }) : receipt);
        await Promise.resolve();
        assert.deepEqual(await result, { kind: "unknown" });
      }
      assert.equal(signals.length, stage === "before" ? 0 : 1);
    }
  });
}
