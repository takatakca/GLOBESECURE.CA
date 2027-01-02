import test from "node:test";
import assert from "node:assert/strict";
import { startPendingRead } from "../lib/pending-read.mjs";
import { checkReportReceipt, publishReviewedReport } from "../lib/report-receipt.mjs";

const incidentId = "113e4567-e89b-42d3-a456-426614174000";
const published_at = "2027-01-01T21:30:00.000Z";
const page = { cursor: null, day: null, category: null, incidents: [], nextCursor: null };
const reviewed = {
  incidentId, title: "Bilan du soir", body: "La visite de contrôle de ce soir est terminée.", reviewed: true
};
const report = { id: "923e4567-e89b-42d3-a456-426614174000", incident_id: incidentId, published_at };
const published = { incident_id: incidentId, published: true, published_at };
const conflict = { error: "Rapport déjà publié.", code: "already_published", incident_id: incidentId };
const pending = request => startPendingRead(null, {}, request).result;
const receipt = request => checkReportReceipt(incidentId, request);
const publish = request => publishReviewedReport(reviewed, request);

for (const [name, run, status, data, expected] of [
  ["pending list", pending, 200, page, { kind: "ready", page }],
  ["publication lookup", receipt, 200, published, { kind: "exists", publishedAt: published_at }],
  ["unpublished lookup", receipt, 200, { incident_id: incidentId, published: false }, { kind: "pending" }],
  ["publication", publish, 201, { ok: true, report }, { kind: "confirmed" }],
  ["existing publication", publish, 409, conflict, { kind: "exists" }]
]) {
  test(name + " accepts a complete JSON response with optional media parameters", async () => {
    for (const type of ["application/json", "Application/JSON; charset=utf-8", "application/json; profile=report"]) {
      const response = Response.json(data, { status, headers: { "Content-Type": type } });
      assert.deepEqual(await run(() => response), expected);
      assert.equal(response.bodyUsed, true);
    }
  });

  test(name + " rejects partial, redirected or non-JSON replies before decoding and without retry", async () => {
    for (const patch of [
      { range: "" }, { range: "bytes 0-19/100" }, { redirected: true }, { status: 206 },
      { type: null }, { type: "text/plain" }, { type: "application/jsonp" }
    ]) {
      const response = Response.json(data, { status: patch.status ?? status });
      if (patch.range !== undefined) response.headers.set("Content-Range", patch.range);
      if (patch.redirected) Object.defineProperty(response, "redirected", { value: true });
      if (patch.type === null) response.headers.delete("Content-Type");
      else if (patch.type) response.headers.set("Content-Type", patch.type);
      let calls = 0;
      const result = await run(() => { calls++; return response; });
      assert.deepEqual(result, { kind: run === pending ? "unavailable" : "unknown" });
      assert.equal(response.bodyUsed, false);
      assert.equal(calls, 1);
    }
  });
}
