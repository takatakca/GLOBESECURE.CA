import test from "node:test";
import assert from "node:assert/strict";
import { pendingCursor, pendingPage, validPendingPage } from "../lib/pending-reports.mjs";
import { reviewedPayload } from "../lib/reports.mjs";

const rows = Array.from({ length: 31 }, (_, n) => ({
  id: "123e4567-e89b-42d3-a456-" + String(100 - n).padStart(12, "0"),
  category: "access", created_at: "2026-12-31T04:00:00.000Z",
  summary: "Observation interne à relire.", agent_sub: "private", tenant_id: "synthetic"
}));

test("only one valid anchor can select the next page", () => {
  const id = rows[0].id;
  assert.equal(pendingCursor(new URLSearchParams()), null);
  assert.equal(pendingCursor(new URLSearchParams({ cursor: id })), id);
  for (const query of ["cursor=", "cursor=bad", "cursor=" + id + "&cursor=" + id])
    assert.equal(pendingCursor(new URLSearchParams(query)), false);
});

test("lookahead, invalid pages, and private identity fields never become selectable incidents", () => {
  const page = pendingPage(rows);
  assert.equal(page.incidents.length, 30);
  assert.equal(page.nextCursor, rows[29].id);
  assert.equal(pendingPage(rows.slice(0, 30)).nextCursor, null);
  assert.deepEqual(pendingPage([]), { incidents: [], nextCursor: null });
  assert.deepEqual(Object.keys(page.incidents[0]), ["id", "category", "created_at", "summary"]);
  assert.ok(validPendingPage(page, null));
  assert.equal(validPendingPage(page, rows[0].id), false);
  assert.equal(validPendingPage({ ...page, nextCursor: rows[30].id }, null), false);
  assert.equal(validPendingPage(pendingPage([rows[0], rows[0]]), null), false);
});

test("only the selected incident on the current page can authorize the public text", () => {
  const draft = { incidentId: rows[30].id, title: "Inspection", body: "Le contrôle du bâtiment est maintenant terminé." };
  assert.equal(reviewedPayload(draft, draft, pendingPage(rows).incidents), null);
  assert.deepEqual(reviewedPayload(draft, draft, pendingPage(rows.slice(30)).incidents),
    { ...draft, reviewed: true });
});
