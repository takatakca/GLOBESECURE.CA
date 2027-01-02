import test from "node:test";
import assert from "node:assert/strict";
import { loadPatrolVisits, validPatrolVisitPage } from "../lib/patrol-visit-page.mjs";
import { requestCheckpointChange } from "../lib/checkpoint-receipt.mjs";

const id = n => "df32461b-62fa-4a71-9e8c-" + String(n).padStart(12, "0");
const siteId = id(900);
const before = "2028-02-29T11:00:00.123Z";
const visit = n => ({
  id: id(n), agent_sub: "agent", site_id: siteId, site_name: "Site test", label: "Entrée", visited_at: before,
});
const page = (visits, next_after = null) => ({ visits, next_after });
const valid = (data, scope = {}) => validPatrolVisitPage(data, { siteId: "", seenIds: [], ...scope });

test("access loss interrupts a pending checkpoint change without awaiting any denial body", async () => {
  for (const status of [401, 403]) {
    const writeOwner = new AbortController();
    const history = new AbortController();
    const change = { method: "POST", body: { siteId, label: "Entrée" }, siteName: "Site test" };
    const late = Promise.withResolvers();
    let writes = 0, bodies = 0, denied = 0;
    const write = requestCheckpointChange(change, writeOwner.signal, {
      request: async () => { writes++; return late.promise; },
    });
    const request = async () => ({ status, json() { bodies++; return new Promise(() => {}); } });
    const onDenied = () => { denied++; writeOwner.abort(); };
    const result = await loadPatrolVisits({ siteId, seenIds: [] }, history.signal, { request, onDenied });
    assert.deepEqual(result, { kind: "denied" });
    assert.equal(denied, 1);
    assert.equal(bodies, 0);
    assert.equal(writeOwner.signal.aborted, true);
    assert.deepEqual(await write, { kind: "uncertain" });
    late.resolve({ status: 201, json() { bodies++; return {}; } });
    await late.promise;
    assert.equal(bodies, 0);
    assert.equal(writes, 1);
  }
});

test("a superseded response cannot clear a new view or supply rows", async () => {
  const owner = new AbortController();
  const late = Promise.withResolvers();
  let denied = 0;
  const result = loadPatrolVisits({ siteId, seenIds: [] }, owner.signal, {
    request: () => late.promise, onDenied: () => { denied++; },
  });
  owner.abort();
  assert.deepEqual(await result, { kind: "unavailable" });
  late.resolve({ status: 403 });
  await late.promise;
  assert.equal(denied, 0);
});

test("history only submits the site filter and final boundary and drops unsafe responses", async () => {
  const scope = { siteId, seenIds: [id(1), id(2)], before };
  const data = page([visit(3)]);
  const ok = { status: 200, json: async () => data,
    headers: new Headers({ "Content-Type": "application/json", "Cache-Control": "private, no-store" }) };
  for (const [response, expected] of [
    [ok, { kind: "ready", page: data }],
    [{ ...ok, status: 404 }, { kind: "stale" }],
    [{ ...ok, status: 206 }, { kind: "unavailable" }],
    [{ ...ok, headers: new Headers({ "Content-Type": "text/plain", "Cache-Control": "no-store" }) }, { kind: "unavailable" }],
    [{ ...ok, redirected: true }, { kind: "unavailable" }],
    [{ ...ok, json: async () => ({ ...data, error: "ignored" }) }, { kind: "unavailable" }],
  ]) {
    let sent;
    const request = async (url, options) => { sent = [url, options]; return response; };
    const result = await loadPatrolVisits(scope, new AbortController().signal, { request });
    assert.deepEqual(result, expected);
    assert.equal(sent[0], "/api/supervision/patrol?view=visits&siteId=" + siteId + "&after=" + id(2));
    assert.equal(sent[1].redirect, "error");
    assert.equal(sent[1].mode, "same-origin");
    assert.equal(sent[1].cache, "no-store");
  }
});

test("a final visit page may be empty and only a full page can point to its last visit", () => {
  const rows = Array.from({ length: 100 }, (_, i) => visit(i + 1));
  assert.equal(valid(page([])), true);
  assert.equal(valid(page([]), { before, seenIds: rows.map(row => row.id) }), true);
  assert.equal(valid(page(rows)), true);
  assert.equal(valid(page(rows, id(100))), true);
  assert.equal(valid(page(rows, id(99))), false);
  assert.equal(valid(page(rows.slice(1), id(100))), false);
  assert.equal(valid(page([...rows, visit(101)])), false);
});

test("an all-site history may mix sites but a selected site scopes every visit", () => {
  const mixed = page([visit(1), { ...visit(2), site_id: id(901), site_name: "Autre site" }]);
  assert.equal(valid(mixed), true);
  assert.equal(valid(mixed, { siteId }), false);
  assert.equal(valid(page([visit(1)]), { siteId }), true);
  for (const siteId of [null, "bad", [id(900)]]) assert.equal(valid(page([]), { siteId }), false);
});

test("UUID comparisons reject repeated visits anywhere in the current or preceding pages", () => {
  const seenIds = Array.from({ length: 200 }, (_, i) => id(i + 1));
  assert.equal(valid(page([visit(201)]), { seenIds, before }), true);
  for (const n of [1, 72, 200]) {
    const repeated = { ...visit(n), id: id(n).toUpperCase() };
    assert.equal(valid(page([visit(201), repeated]), { seenIds, before }), false);
    assert.equal(valid(page([visit(n), repeated])), false);
  }
  assert.equal(valid(page([visit(1)]), { seenIds: [id(1).toUpperCase()] }), false);
  assert.equal(valid(page([visit(1), visit(1)])), false);
});

test("visit times descend across pages while submillisecond ties may have either UUID order", () => {
  const earlier = { ...visit(3), visited_at: "2028-02-29T11:00:00.122Z" };
  const scope = { before, seenIds: [id(4)] };
  assert.equal(valid(page([visit(1), visit(2), earlier]), scope), true);
  assert.equal(valid(page([visit(2), visit(1)]), scope), true);
  assert.equal(valid(page([earlier, visit(1)]), scope), false);
  assert.equal(valid(page([visit(1)]), { ...scope, before: earlier.visited_at }), false);
  for (const invalid of [
    "2027-02-29T11:00:00.123Z", "2028-02-29T11:00:00Z",
    "2028-02-29T11:00:00.123456Z", "2028-02-29T06:00:00.123-05:00",
  ]) {
    assert.equal(valid(page([{ ...visit(1), visited_at: invalid }])), false);
    assert.equal(valid(page([]), { ...scope, before: invalid }), false);
  }
});

test("only the public visit fields and bounded labels are accepted", () => {
  for (const bad of [null, [], { visits: [] }, page(null), page([null]), { ...page([]), checkpoints: [] }]) {
    assert.equal(valid(bad), false);
  }
  for (const key of Object.keys(visit(1))) {
    const partial = visit(1);
    delete partial[key];
    assert.equal(valid(page([partial])), false, key);
  }
  const check = change => valid(page([{ ...visit(1), ...change }]));
  assert.equal(check({ agent_sub: "a", site_name: "Est", label: "Sud" }), true);
  assert.equal(check({ agent_sub: "a".repeat(200), site_name: "s".repeat(140), label: "x".repeat(120) }), true);
  for (const change of [
    { id: "bad" }, { site_id: null }, { agent_sub: " " }, { agent_sub: ["agent"] }, { agent_sub: "a".repeat(201) },
    { site_name: "ab" }, { site_name: "s".repeat(141) }, { label: "ab" }, { label: "x".repeat(121) },
    { shift_id: id(8) }, { tenant_id: "private" }, { code_digest: "private" },
  ]) assert.equal(check(change), false, JSON.stringify(change));
});
