import test from "node:test";
import assert from "node:assert/strict";
import { publishReviewedReport, checkReportReceipt } from "../lib/report-receipt.mjs";

const incidentId = "113e4567-e89b-42d3-a456-426614174000";
const report = { id: "923e4567-e89b-42d3-a456-426614174000", published_at: "2027-01-01T21:30:00.000Z" };
const reviewed = { incidentId, title: "Bilan du soir", body: "La visite de contrôle de ce soir est terminée.", reviewed: true };

test("a status check is an explicit read with only the incident header", async () => {
  const calls = [];
  const check = await checkReportReceipt(incidentId, (url, options) => {
    calls.push({ url, options });
    return Response.json({ published: true, published_at: report.published_at });
  });
  assert.deepEqual(check, { kind: "exists", publishedAt: report.published_at });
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
    return Response.json({ ok: true, report }, { status: 201 });
  };
  assert.equal((await publishReviewedReport({ ...reviewed, reviewed: false }, send)).kind, "invalid");
  assert.equal((await publishReviewedReport({ ...reviewed, summary: "private" }, send)).kind, "confirmed");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/supervision/reports");
  assert.equal(calls[0].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].options.body), reviewed);
  for (const [status, expected] of [[200,"unknown"],[409,"exists"],[403,"denied"],[503,"unknown"]]) {
    assert.equal((await publishReviewedReport(reviewed, () => Response.json({ ok:true, report }, {status}))).kind, expected);
  }
  assert.equal((await publishReviewedReport(reviewed, () => Response.json({ ok:true, report:{id:report.id} }, {status:201}))).kind, "unknown");
});

test("an ambiguous read cannot unlock a new attempt or report success", async () => {
  const check = value => checkReportReceipt(incidentId, () => Response.json(value));
  assert.equal((await check({ published:false })).kind, "pending");
  for (const value of [{}, { published:true }, { published:"false" }, { published:false, published_at:report.published_at }]) {
    assert.equal((await check(value)).kind, "unknown");
  }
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
        return { status: limit === 30000 ? 201 : 200, json: () => late.promise };
      }, clock);
      await Promise.resolve();
      timer();
      assert.deepEqual(await result, { kind: "unknown" });
      assert.equal(signal.aborted, true);
      assert.equal(timer, null);
      late.resolve({ ok:true, report, published:true, published_at:report.published_at });
      await Promise.resolve();
      assert.equal(calls, 1);
    }
  }
});
