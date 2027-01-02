import test from "node:test";
import assert from "node:assert/strict";
import { parseTaskHistory, validTaskHistory } from "../lib/site-task-history.mjs";

const taskId = "ef429fc2-1dc7-406d-9143-4e08519dbbb6";
const params = { history: taskId.toUpperCase(), version: "3", status: "completed", before: "3.complete" };
const parse = changes => parseTaskHistory(new URLSearchParams({ ...params, ...changes }));
const query = { taskId, version: 3, status: "completed", before: "3.complete" };

test("a history query has exactly one of each selector and normalizes the task UUID", () => {
  assert.deepEqual(parse({}), query);
  for (const key of Object.keys(params)) {
    const search = new URLSearchParams(params);
    search.append(key, params[key]);
    assert.equal(parseTaskHistory(search), null);
    search.delete(key);
    assert.equal(parseTaskHistory(search), null);
  }
  for (const invalid of [{ history: "missing" }, { status: "done" }, { tasks: "1" }]) {
    assert.equal(parse(invalid), null);
  }
  for (const version of ["", "0", "-1", "03", "3.0", "3e0", "+3", "2147483648"]) {
    assert.equal(parse({ version, before: "1.acknowledge" }), null, version);
  }
  const before = "2147483647.revise";
  assert.deepEqual(parse({ version: "2147483647", before, status: "pending" }),
    { taskId, version: 2147483647, status: "pending", before });
});

test("the exclusive cursor must be a possible action at or before the displayed task state", () => {
  for (const [status, before] of [
    ["pending", "3.revise"], ["pending", "1.acknowledge"], ["acknowledged", "3.acknowledge"],
    ["completed", "2.revise"], ["completed", "3.acknowledge"]
  ]) assert.deepEqual(parse({ status, before }), { ...query, status, before });
  for (const before of [
    "", "1.create", "1.revise", "2.complete", "4.revise", "4.acknowledge", "0.acknowledge",
    "03.complete", "3.complete.extra", "3.done", "3", "3.REVISE"
  ]) assert.equal(parse({ before }), null, before);
  assert.equal(parse({ status: "pending", before: "3.acknowledge" }), null);
  assert.equal(parse({ status: "pending" }), null);
  assert.equal(parse({ status: "acknowledged" }), null);
});

function event(version, action = version === 1 ? "create" : "revise") {
  return {
    version, action, actor_sub: action === "acknowledge" ? "agent" : "supervisor",
    title: "Entrée du site", instructions: "Vérifier la porte.", proof: "",
    due_at: "2026-04-01T20:00:00.000Z", created_at: "2026-04-01T10:00:00.000Z",
  };
}
const events = [
  event(1), event(1, "acknowledge"),
  { ...event(2), created_at: "2026-04-01T06:00:00.123456-04:00" }, event(3),
  { ...event(3, "acknowledge"), created_at: "2026-04-01T09:59:59.999Z" }
];
const page = { ...query, events, has_more: false };

function checkPage(data, request) {
  const [version, action] = request.before.split(".");
  const anchor = event(Number(version), action);
  if (action === "complete") anchor.actor_sub = "agent";
  return validTaskHistory(data, request, { agent: "agent", anchor });
}

test("journal reads require the independently known boundary and assigned agent", () => {
  assert.equal(validTaskHistory(page, query), false);
  assert.equal(validTaskHistory(page, query, { agent: "agent" }), false);
  assert.equal(validTaskHistory(page, query, { anchor: event(3, "complete") }), false);
});

test("event order follows the journal, including revisions with or without acknowledgement", () => {
  assert.equal(checkPage(page, query), true);
  for (const [before, length] of [["1.acknowledge", 1], ["2.revise", 2], ["3.revise", 3], ["3.acknowledge", 4]]) {
    const request = { ...query, before };
    assert.equal(checkPage({ ...page, before, events: events.slice(0, length) }, request), true);
  }
  for (const broken of [
    [], events.slice(0, -1), [...events, event(3, "complete")],
    [event(1), event(3), event(3, "acknowledge")],
    [event(1), event(2), event(3, "acknowledge")],
    [event(1), event(2, "create"), ...events.slice(3)],
    [event(1), event(1, "acknowledge"), ...events.slice(1)],
    [event(1), event(1, "acknowledge"), event(1, "complete"), ...events.slice(2)],
    [event(1), event(3), event(2), ...events.slice(3)]
  ]) assert.equal(checkPage({ ...page, events: broken }, query), false);
});

test("history pages are bound to their query and contain only the requested event fields", () => {
  for (const change of [
    { taskId: "48bd8cf8-ddc0-488a-8c96-38a88a46c1ba" }, { version: 4 }, { status: "pending" },
    { before: "3.acknowledge" }, { has_more: 0 }, { tenant_id: "private" }, { events: null }
  ]) assert.equal(checkPage({ ...page, ...change }, query), false);
  for (const original of [page, events[0]]) {
    for (const key of Object.keys(original)) {
      const partial = { ...original };
      delete partial[key];
      const data = original === page ? partial : { ...page, events: [partial, ...events.slice(1)] };
      assert.equal(checkPage(data, query), false, key);
    }
  }
  for (const change of [
    { shift_id: taskId }, { proof: "unexpected" }, { actor_sub: null }, { title: 1 },
    { instructions: [] }, { due_at: "invalid" }, { created_at: "invalid" }, { version: "1" },
    { due_at: "2026-02-30T10:00:00Z" }, { created_at: "2026-10-05T24:00:00.000Z" }
  ]) {
    const first = { ...events[0], ...change };
    assert.equal(checkPage({ ...page, events: [first, ...events.slice(1)] }, query), false);
  }
});

test("only a full page without the creation event can have more history", () => {
  function check(first, count, has_more) {
    const version = first + count;
    const request = { taskId, version, status: "pending", before: version + ".revise" };
    const rows = Array.from({ length: count }, (_, i) => event(first + i));
    return checkPage({ ...request, events: rows, has_more }, request);
  }
  assert.equal(check(1, 20, false), true);
  assert.equal(check(1, 20, true), false);
  assert.equal(check(1, 21, false), false);
  assert.equal(check(2, 20, true), true);
  assert.equal(check(2, 20, false), false);
  assert.equal(check(2, 19, true), false);
  assert.equal(check(2, 21, true), false);

  const request = { taskId, version: 21, status: "pending", before: "21.revise" };
  const rows = [event(1, "acknowledge"), ...Array.from({ length: 19 }, (_, i) => event(i + 2))];
  assert.equal(checkPage({ ...request, events: rows, has_more: true }, request), true);
});
