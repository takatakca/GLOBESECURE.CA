import test from "node:test";
import assert from "node:assert/strict";
import { fetchSupervisorList, validSupervisorList } from "../lib/supervisor-list.mjs";

const id = n => "ac2931ff-f7b4-4627-83c2-" + String(n).padStart(12, "0");
const shift = n => ({
  id: id(n), agent_sub: "agent-" + n, title: "Quart de nuit", site_id: id(900), site_label: "Site test",
  starts_at: "2026-11-01T03:30:00.000Z", ends_at: "2026-11-01T06:30:00.000Z",
  created_at: "2026-10-12T12:00:00.000Z", status: "scheduled", revision: "9007199254740993",
});
const agent = n => ({ agent_sub: "agent-" + n, registered_at: "2026-10-01T12:00:00.000Z" });
const query = { path: [null], rosterPage: 1, day: "" };
const empty = { assignments: [], next_after: null, roster: [], roster_page: 1, roster_has_more: false };
const valid = (data, selection = {}) => validSupervisorList({ ...empty, ...data }, { ...query, ...selection });

test("assignment and roster pagination are independent at the 200-row limit", () => {
  const assignments = Array.from({ length: 200 }, (_, i) => shift(i + 1));
  const roster = Array.from({ length: 200 }, (_, i) => agent(i + 1));
  const next_after = assignments.at(-1).id;
  assert.equal(valid({}), true);
  assert.equal(valid({ assignments, roster }), true);
  assert.equal(valid({ assignments, next_after }), true);
  assert.equal(valid({ roster, roster_page: 3, roster_has_more: true }, { rosterPage: 3 }), true);
  assert.equal(valid({ assignments, next_after, roster, roster_has_more: true }), true);
  for (const invalid of [
    { assignments, next_after: id(199) }, { assignments: assignments.slice(1), next_after },
    { assignments: [...assignments, shift(201)] }, { roster: [...roster, agent(201)] },
    { roster: roster.slice(1), roster_has_more: true }, { roster_has_more: 0 },
    { roster_page: 2 }, { roster_page: "1" },
  ]) assert.equal(valid(invalid), false);
});

test("later assignment pages exclude every prior anchor while the roster can still change pages", () => {
  const selection = { path: [null, id(200), id(400)], rosterPage: 2 };
  const data = { assignments: [shift(401)], roster: [agent(7)], roster_page: 2 };
  assert.equal(valid(data, selection), true);
  assert.equal(valid({ ...data, roster_page: 1 }, selection), false);
  for (const n of [200, 400, 401]) {
    assert.equal(valid({ ...data, assignments: [shift(401), shift(n)] }, selection), false);
  }
  assert.equal(valid({ ...data, roster: [agent(7), agent(7)] }, selection), false);
});

test("assignments ascend and registrations descend without imposing tie breakers on milliseconds", () => {
  const later = { ...shift(3), starts_at: "2026-11-01T03:30:00.001Z" };
  const earlier = { ...agent(3), registered_at: "2026-10-01T11:59:59.999Z" };
  assert.equal(valid({ assignments: [shift(2), shift(1), later], roster: [agent(2), agent(1), earlier] }), true);
  assert.equal(valid({ assignments: [later, shift(1)] }), false);
  assert.equal(valid({ roster: [earlier, agent(1)] }), false);
});

test("a Montréal day must match the request and every shift, even across midnight", () => {
  const day = "2026-11-01";
  const data = { day, assignments: [shift(1)] };
  assert.equal(valid(data, { day }), true);
  assert.equal(valid({ ...data, day: "2026-10-31" }, { day: "2026-10-31" }), true);
  assert.equal(valid(data), false);
  assert.equal(valid({}, { day }), false);
  assert.equal(valid({ day }, { day: "2026-10-31" }), false);
  assert.equal(valid({ day: "2026-11-31" }, { day: "2026-11-31" }), false);
  const adjacent = { ...shift(2), starts_at: "2026-11-02T05:00:00.000Z", ends_at: "2026-11-02T07:00:00.000Z" };
  assert.equal(valid({ day, assignments: [shift(1), adjacent] }, { day }), false);
});

test("only the public list fields and complete rows are allowed", () => {
  for (const data of [null, [], { ...empty, tenant_id: "private" }, { ...empty, assignments: null },
    { ...empty, roster: [null] }, { ...empty, assignments: [null] }]) {
    assert.equal(validSupervisorList(data, query), false);
  }
  for (const [key, source] of [[null, empty], ["assignments", shift(1)], ["roster", agent(1)]]) {
    for (const field of Object.keys(source)) {
      const partial = { ...source };
      delete partial[field];
      const data = key ? { ...empty, [key]: [partial] } : partial;
      assert.equal(validSupervisorList(data, query), false, field);
    }
  }
});

test("assignment reviews retain cancelled and unlinked shifts but reject malformed or private data", () => {
  const check = change => valid({ assignments: [{ ...shift(1), ...change }] });
  assert.equal(check({ status: "cancelled", site_id: null, revision: "0" }), true);
  for (const change of [
    { id: "bad" }, { site_id: "bad" }, { site_label: "" }, { title: " " }, { agent_sub: null },
    { status: "inactive" }, { revision: 1 }, { revision: "9223372036854775808" }, { ends_at: shift(1).starts_at },
    { created_at: "2026-02-29T12:00:00.000Z" }, { created_at: "2026-10-12T12:00:00Z" }, { created_by_sub: "private" },
  ]) assert.equal(check(change), false);
});

test("roster identities are exact, bounded and limited to the subject and registration time", () => {
  const check = change => valid({ roster: [{ ...agent(1), ...change }] });
  for (const agent_sub of ["a", "a".repeat(200)]) assert.equal(check({ agent_sub }), true);
  for (const agent_sub of [null, "", " ", " agent", "agent ", "a".repeat(201)]) assert.equal(check({ agent_sub }), false);
  assert.equal(check({ registered_at: "2026-10-01T08:00:00.000-04:00" }), false);
  assert.equal(check({ registered_at: "2026-11-31T12:00:00.000Z" }), false);
  assert.equal(check({ email: "private" }), false);
});

test("read denial is distinct from a missing page or an unreadable response, with no error body displayed", async () => {
  const { signal } = new AbortController();
  let reads = 0;
  for (const [status, expected] of [
    [401, { denied: true }], [403, { denied: true }], [404, { missing: true }],
    [206, null], [302, null], [429, null], [500, null],
  ]) {
    const response = { status, json() { reads++; return empty; } };
    assert.deepEqual(await fetchSupervisorList(query, signal, async () => response), expected);
  }
  assert.equal(reads, 0);
  for (const response of [
    { status: 200, redirected: true, json: () => empty },
    { status: 200, json: () => ({ ...empty, roster: [null] }) },
  ]) assert.equal(await fetchSupervisorList(query, signal, async () => response), null);
});

test("only a current complete response is returned and local choices never enter the URL", async () => {
  const controller = new AbortController();
  const { signal } = controller;
  const request = async (url, options) => {
    assert.equal(url, "/api/supervision/assignments?rosterPage=1");
    assert.deepEqual(options, { signal, cache: "no-store", credentials: "same-origin", mode: "same-origin", redirect: "error" });
    return { status: 200, json: () => empty };
  };
  assert.deepEqual(await fetchSupervisorList({ ...query, agent: "agent-9" }, signal, request), { page: empty });
  const late = async () => ({ status: 200, json() { controller.abort(); return empty; } });
  assert.equal(await fetchSupervisorList(query, signal, late), null);
  assert.equal(await fetchSupervisorList(query, signal, () => assert.fail("stale request")), null);
});
