import test from "node:test";
import assert from "node:assert/strict";
import { categories } from "../lib/incidents.mjs";
import { pendingQuery, pendingPage, validPendingPage } from "../lib/pending-reports.mjs";
import { reviewedPayload } from "../lib/reports.mjs";

const rows = Array.from({ length: 31 }, (_, n) => ({
  id: "123e4567-e89b-42d3-a456-" + String(100 - n).padStart(12, "0"),
  category: "access", created_at: "2026-12-31T04:00:00.000Z",
  summary: "Observation interne à relire.", agent_sub: "private", tenant_id: "synthetic"
}));

test("only one valid anchor can select the next page", () => {
  const id = rows[0].id;
  const parse = query => pendingQuery(new URLSearchParams(query));
  const first = { cursor: null, day: null, category: null };
  assert.deepEqual(parse(""), first);
  assert.deepEqual(parse({ cursor: id }), { ...first, cursor: id });
  assert.deepEqual(parse({ cursor: id.toUpperCase() }), { ...first, cursor: id });
  for (const query of ["cursor=", "cursor=bad", "cursor=" + id + "%20", "limit=30", "Cursor=" + id,
    "cursor=" + id + "&tenant_id=other", "cursor=" + id + "&cursor=" + id, "cursor=" + id + "&%63ursor=" + id])
    assert.equal(parse(query), null, query);
});

test("lookahead, invalid pages, and private identity fields never become selectable incidents", () => {
  const page = pendingPage(rows);
  assert.equal(page.incidents.length, 30);
  assert.equal(page.nextCursor, rows[29].id);
  assert.equal(pendingPage(rows.slice(0, 30)).nextCursor, null);
  assert.deepEqual(pendingPage([]), { cursor: null, day: null, category: null, incidents: [], nextCursor: null });
  assert.equal(page.cursor, null);
  assert.deepEqual(Object.keys(page.incidents[0]), ["id", "category", "created_at", "summary"]);
  assert.ok(validPendingPage(page, null));
  assert.equal(validPendingPage(page, rows[0].id), false);
  assert.equal(validPendingPage({ ...page, nextCursor: rows[30].id }, null), false);
  assert.equal(validPendingPage(pendingPage([rows[0], rows[0]]), null), false);
});

test("later pages echo only their requested boundary, including empty results", () => {
  const cursor = rows[29].id;
  const last = pendingPage(rows.slice(30), cursor.toUpperCase());
  assert.equal(last.cursor, cursor);
  assert.equal(validPendingPage(last, cursor), true);
  assert.equal(validPendingPage(last, cursor.toUpperCase()), true);
  assert.equal(validPendingPage(last, null), false);
  assert.equal(validPendingPage(last, rows[1].id), false);
  assert.equal(validPendingPage({ ...last, nextCursor: last.incidents[0].id }, cursor), false);
  const empty = pendingPage([], cursor);
  assert.deepEqual(empty, { cursor, day: null, category: null, incidents: [], nextCursor: null });
  assert.equal(validPendingPage(empty, cursor), true);
  assert.equal(validPendingPage({ ...empty, cursor: "bad" }, "bad"), false);
  const [item] = last.incidents;
  for (const incidents of [
    [{ ...item, id: cursor.toUpperCase() }],
    [item, { ...item, id: item.id.toUpperCase() }]
  ]) assert.equal(validPendingPage({ ...last, incidents }, cursor), false);
});

test("only exact supervisor queue fields and complete incident rows pass validation", () => {
  const page = pendingPage(rows.slice(0, 1));
  const [item] = page.incidents;
  for (const payload of [null, [], {}, { ...page, extra: true }, { ...page, incidents: null },
    { ...page, incidents: [null] }, { ...page, incidents: rows.map(({ id }) => ({ ...item, id })) }]) {
    assert.equal(validPendingPage(payload, null), false);
  }
  for (const key of Object.keys(page)) {
    const partial = { ...page };
    delete partial[key];
    assert.equal(validPendingPage(partial, null), false, key);
  }
  for (const key of Object.keys(item)) {
    const partial = { ...item };
    delete partial[key];
    assert.equal(validPendingPage({ ...page, incidents: [partial] }, null), false, key);
  }
  for (const change of [{ agent_sub: "private" }, { tenant_id: "other" }, { shift_id: rows[1].id },
    { id: [item.id] }, { id: "invalid" }, { category: "unknown" }, { category: ["access"] }]) {
    assert.equal(validPendingPage({ ...page, incidents: [{ ...item, ...change }] }, null), false);
  }
});

test("all incident categories accept summaries bounded in Unicode code points", () => {
  const valid = changes => validPendingPage(pendingPage([{ ...rows[0], ...changes }]), null);
  for (const category of categories) assert.equal(valid({ category }), true, category);
  for (const summary of ["🟢".repeat(20), "A\n" + "🟢".repeat(3998)]) {
    assert.equal(valid({ summary }), true);
  }
  for (const summary of [null, " ".repeat(20), "🟢".repeat(19), "x".repeat(4001),
    rows[0].summary + "\0", "\ud800" + rows[0].summary, rows[0].summary + "\udfff"]) {
    assert.equal(valid({ summary }), false);
  }
});

test("creation times descend but database microseconds can hide either UUID order", () => {
  const [first, second] = rows;
  const valid = items => validPendingPage(pendingPage(items), null);
  const older = { ...second, created_at: "2026-12-31T03:59:59.999Z" };
  assert.equal(valid([first, older]), true);
  assert.equal(valid([older, first]), false);
  assert.equal(valid([first, second]), true);
  assert.equal(valid([second, first]), true);
  for (const created_at of [null, "2026-02-29T04:00:00.000Z", "2026-12-31T04:00:00Z",
    "2026-12-31T04:00:00.000+00:00", "2026-12-31T04:00:00.000001Z"]) {
    assert.equal(valid([{ ...first, created_at }]), false);
  }
});

test("only the selected incident on the current page can authorize the public text", () => {
  const draft = { incidentId: rows[30].id, title: "Inspection", body: "Le contrôle du bâtiment est maintenant terminé." };
  assert.equal(reviewedPayload(draft, draft, pendingPage(rows).incidents), null);
  assert.deepEqual(reviewedPayload(draft, draft, pendingPage(rows.slice(30)).incidents),
    { ...draft, reviewed: true });
});
