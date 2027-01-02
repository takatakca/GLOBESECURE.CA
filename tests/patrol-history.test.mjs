import test from "node:test";
import assert from "node:assert/strict";
import { validVisitPage, visitHistoryParams, visitHistoryUrl } from "../lib/patrol-history.mjs";
import { readShiftVisits } from "../lib/patrol-history-store.mjs";

const shiftId = "fc699e9b-2e1f-492e-9747-3278e9605928";
const after = "a53677dd-d009-42c6-8854-854321006816";
const parse = value => visitHistoryParams(new URLSearchParams(value));

test("a broken shift or cursor never falls back to all shifts", () => {
  assert.deepEqual(parse(""), { legacy: true });
  assert.deepEqual(parse({ shiftId }), { shiftId, after: null });
  assert.deepEqual(parse({ shiftId, after }), { shiftId, after });
  for (const input of ["shiftId=", "shiftId=bad", { after }, { shiftId, after: "" },
    { shiftId, tenant: "other" }, "shiftId="+shiftId+"&%73hiftId="+shiftId,
    "shiftId="+shiftId+"&after="+after+"&after="+after]) assert.equal(parse(input), null);
  assert.equal(visitHistoryUrl(null, null), "/api/agent/patrol");
  assert.equal(visitHistoryUrl(null, after), null);
  assert.equal(visitHistoryUrl([shiftId], null), null);
  assert.equal(visitHistoryUrl(shiftId, "bad"), null);
  assert.equal(visitHistoryUrl(shiftId, after), "/api/agent/patrol?shiftId="+shiftId+"&after="+after);
});

test("a missing shift, missing anchor and empty shift are distinct", async () => {
  const read = rows => readShiftVisits({ async query(_sql, values) {
    assert.deepEqual(values, ["org", "agent", shiftId, after, 51]);
    return { rows };
  }}, { tenant: "org", sub: "agent" }, { shiftId, after });
  assert.deepEqual(await read([]), { error: "shift_changed" });
  assert.deepEqual(await read([{ id: null, valid_anchor: false }]), { error: "page_missing" });
  assert.deepEqual(await read([{ id: null, valid_anchor: true }]), { visits: [], next_after: null });
  const rows = Array.from({ length: 51 }, (_, i) => ({
    valid_anchor: true, id: "60544f66-041c-4ac1-a05d-" + String(i).padStart(12, "0"),
    visited_at: "2027-01-01T00:00:00.000Z", label: "Entrée", site_name: "Est", agent_sub: "internal"
  }));
  const page = await read(rows);
  assert.equal(page.visits.length, 50);
  assert.equal(page.next_after, rows[49].id);
  assert.deepEqual(Object.keys(page.visits[0]).sort(), ["id", "label", "site_name", "visited_at"]);
  assert.equal(validVisitPage(page, shiftId, after), true);
  assert.equal(validVisitPage({ ...page, next_after: rows[50].id }, shiftId, after), false);
  assert.equal(validVisitPage(page, shiftId, rows[0].id), false);
  assert.equal(validVisitPage({ visits: page.visits }, shiftId, null), false);
  assert.equal(validVisitPage({ visits: page.visits }, null, null), true);
  assert.equal(validVisitPage({ visits: rows, next_after: null }, shiftId, null), false);
  assert.equal((await read(rows.slice(0, 50))).next_after, null);
});
