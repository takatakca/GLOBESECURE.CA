import test from "node:test";
import assert from "node:assert/strict";
import { matchesTaskReceipt, requestAgentProgress, requestSiteTasks } from "../lib/site-task-transport.mjs";

const assignmentId = "123e4567-e89b-42d3-a456-426614174000";
const taskId = "123e4567-e89b-42d3-a456-426614174001";
const shiftId = "123e4567-e89b-42d3-a456-426614174002";
const draft = { title: "  Portail ", instructions: "Vérifier.\r\nFermer.", dueAt: "2028-02-29T12:00Z" };
const pending = { id: taskId, title: "Portail", instructions: "Vérifier.\nFermer.", status: "pending",
  proof: "", due_at: "2028-02-29T12:00:00.000Z" };
const create = { action: "create", assignmentId, assignmentVersion: "5", ...draft };
const revise = { action: "revise", taskId, version: 1, expectedStatus: "pending", ...draft };
const acknowledge = { action: "acknowledge", taskId, version: 2, shiftId };
const complete = { ...acknowledge, action: "complete", proof: "  Terminé.\r\nFermé." };
const created = { ...pending, version: 1, assignment_id: assignmentId, assignment_version: "5" };
const revised = { ...pending, version: 2 };
const read = { ...revised, status: "acknowledged", shift_id: shiftId };
const done = { ...read, status: "completed", proof: "Terminé.\nFermé." };

test("a revision receipt requires an observed status but never echoes it as a new state", () => {
  const change = { ...revise, expectedStatus: "acknowledged" };
  assert.equal(matchesTaskReceipt(change, 200, { task: revised }), true);
  assert.equal(matchesTaskReceipt({ ...change, expectedStatus: undefined }, 200, { task: revised }), false);
  assert.equal(matchesTaskReceipt(change, 200, { task: { ...revised, status: "acknowledged" } }), false);
  assert.equal(matchesTaskReceipt(change, 200, { task: { ...revised, expectedStatus: "pending" } }), false);
});

test("a text revision still requires the displayed millisecond in its receipt", () => {
  const request = { ...revise, dueAt: "2028-02-29T12:00:00.123Z" };
  const receipt = due_at => matchesTaskReceipt(request, 200, { task: { ...revised, due_at } });
  assert.equal(receipt(request.dueAt), true);
  assert.equal(receipt("2028-02-29T12:00:00.124Z"), false);
  // PostgreSQL retains the extra digits in the event, never in the pg Date receipt.
  assert.equal(receipt("2028-02-29T12:00:00.123345Z"), false);
});

for (const [change, code, task] of [
  [create, 201, created], [revise, 200, revised], [acknowledge, 200, read], [complete, 200, done],
]) {
  test(change.action + " checks the committed values and rejects unrelated or ambiguous receipts", () => {
    const matches = row => matchesTaskReceipt(change, code, { task: row });
    assert.equal(matches(task), true);
    assert.equal(matchesTaskReceipt(change, code === 201 ? 200 : 201, { task }), false);
    for (const body of [null, true, {}, [], { task, error: "" }, { task, ok: false }, { task, extra: true }]) {
      assert.equal(matchesTaskReceipt(change, code, body), false);
    }
    for (const field of Object.keys(task)) {
      const incomplete = { ...task };
      delete incomplete[field];
      assert.equal(matches(incomplete), false, field);
    }
    for (const wrong of [{ id: null }, { version: task.version + 1 }, { status: "unknown" },
      { error: "error" }, { proof: "Different" }, { agent_sub: "extra" },
      change === create || change === revise ? { shift_id: shiftId } : { assignment_id: assignmentId }
    ]) assert.equal(matches({ ...task, ...wrong }), false);
    if (change !== create) assert.equal(matches({ ...task, id: assignmentId }), false);
    if (change === create || change === revise) {
      for (const field of ["title", "instructions", "due_at"]) {
        assert.equal(matches({ ...task, [field]: "Changed" }), false);
      }
    } else {
      assert.equal(matches({ ...task, shift_id: assignmentId }), false);
      for (const wrong of [
        { title: null }, { title: "ab" }, { title: "x".repeat(141) }, { title: "Entrée\nsud" },
        { title: draft.title }, { instructions: draft.instructions },
        { instructions: [] }, { instructions: "    " }, { instructions: "x".repeat(2001) },
        { instructions: "Fermer\0ici" }, { due_at: null }, { due_at: "2027-02-29T12:00:00.000Z" },
        { due_at: "2028-02-29T12:00Z" }, { due_at: "2028-02-29T12:00:00Z" },
        { due_at: "2028-02-29T12:00:00.000+00:00" }, { due_at: "2028-02-29T12:00:00.000001Z" }
      ]) assert.equal(matches({ ...task, ...wrong }), false);
    }
    if (change === create) {
      assert.equal(matches({ ...task, assignment_id: shiftId }), false);
      assert.equal(matches({ ...task, assignment_version: "6" }), false);
    }
  });
}

test("a receipt cannot advance past the database version limit", () => {
  const version = 2147483647;
  assert.equal(matchesTaskReceipt({ ...revise, version }, 200, { task: { ...revised, version: version + 1 } }), false);
  assert.equal(matchesTaskReceipt({ ...acknowledge, version }, 200, { task: { ...read, version } }), true);
});

test("only expected status codes trigger receipt parsing and refusal bodies remain private", async () => {
  for (const [status, kind] of [[400, "invalid"], [413, "invalid"], [415, "invalid"], [422, "invalid"], [409, "conflict"],
    [401, "denied"], [403, "denied"], [404, "denied"], [503, "uncertain"], [200, "uncertain"]]) {
    let reads = 0;
    const result = await requestSiteTasks("/api/supervision/tasks", create, new AbortController().signal,
      async () => ({ status, headers: new Headers({ "Content-Type": "application/json", "Cache-Control": "private, no-store" }),
        json() { reads++; return { task: created }; } }));
    assert.equal(result.kind, kind);
    assert.equal(reads, 0);
  }
});

test("a confirmed creation and a subsequent failed read have independent outcomes", async () => {
  const path = "/api/supervision/tasks";
  const { signal } = new AbortController();
  const calls = [];
  const request = async (_, options) => {
    calls.push(options.method ?? "GET");
    return options.method === "POST"
      ? Response.json({ task: created }, { status: 201, headers: { "Cache-Control": "private, no-store" } })
      : { status: 503 };
  };
  assert.equal((await requestSiteTasks(path, create, signal, request)).kind, "saved");
  assert.equal((await requestSiteTasks(path, null, signal, request)).kind, "unavailable");
  assert.deepEqual(calls, ["POST", "GET"]);
});

const agentUrl = "/api/agent/tasks";
const supervisorUrl = "/api/supervision/tasks";
const page = { tasks: [], tasks_page: 1, tasks_next: null, tasks_total: 0, tasks_truncated: false };
const directory = { ...page, assignments: [], assignments_page: 1, assignments_next: null,
  assignments_total: 0, assignments_truncated: false };
const history = "/api/supervision/tasks?history=" + taskId + "&version=2&status=pending&before=2.revise";
for (const [url, change, status, data] of [
  [history, null, 200, { taskId, version: 2, status: "pending", before: "2.revise", events: [], has_more: false }],
  [agentUrl, null, 200, page], [supervisorUrl, null, 200, directory],
  [agentUrl, acknowledge, 200, { task: read }], [agentUrl, complete, 200, { task: done }],
  [supervisorUrl, create, 201, { task: created }], [supervisorUrl, revise, 200, { task: revised }]
]) {
  const operation = change?.action ?? (url === history ? "history" : url === agentUrl ? "agent list" : "supervisor list");
  async function checkHeaders(headers, valid) {
    const accepted = change ? { kind: "saved" } : { kind: "page", data };
    const refused = { kind: change ? "uncertain" : "unavailable" };
    const calls = [];
    let reads = 0;
    const request = async (path, options) => {
      calls.push([path, options.method ?? "GET"]);
      return { status, headers, json() { reads++; return data; } };
    };
    const { signal } = new AbortController();
    const result = change && url === agentUrl
      ? await requestAgentProgress(change, [{ ...(change === complete ? read : revised),
        can_act: true, shift_id: shiftId, shift_started_at: "2028-02-29T10:00:00.000Z" }], signal, request)
      : await requestSiteTasks(url, change, signal, request);
    const context = JSON.stringify([...headers]);
    assert.deepEqual(calls, [[url, change ? "POST" : "GET"]], context);
    assert.equal(reads, valid ? 1 : 0, context);
    assert.deepEqual(result, valid ? accepted : refused, context);
  }

  test(operation + " requires an explicit no-store directive without conflicting cache instructions", async () => {
    for (const cache of ["no-store", "private, no-store", "NO-CACHE, No-Store, must-revalidate",
      "no-store, max-age=0, s-maxage=0, proxy-revalidate, no-transform"]) {
      await checkHeaders(new Headers({ "Content-Type": "application/json", "Cache-Control": cache }), true);
    }
    for (const cache of [null, "", "private, no-cache", "max-age=0", "x-no-store", "no-store=true",
      'private="no-store"', 'extension="x, no-store, y"', "no-store, public", "public, PRIVATE, no-store",
      "no-store, max-age=1", "no-store, s-maxage=60", "no-store, immutable", "no-store,,private"]) {
      const headers = new Headers({ "Content-Type": "application/json" });
      if (cache !== null) headers.set("Cache-Control", cache);
      await checkHeaders(headers, false);
    }
  });

  test(operation + " parses only complete JSON with an unambiguous media type", async () => {
    const json = "application/json";
    for (const [type, range, valid = false] of [
      [json, undefined, true], ["Application/JSON; Charset=UTF-8", undefined, true],
      ['application/json; charset="utf-8"', undefined, true],
      [json, ""], [json, "bytes 0-15/42"], [undefined], [""], ["text/plain"], ["application/jsonp"],
      ["application/json, application/json"], ["application/json; charset=UTF-8, text/html"],
      ["application/json; charset=iso-8859-1"], ["application/json; charset=utf-8; charset=utf-8"]
    ]) {
      const headers = new Headers({ "Cache-Control": "private, no-store" });
      if (type !== undefined) headers.set("Content-Type", type);
      if (range !== undefined) headers.set("Content-Range", range);
      await checkHeaders(headers, valid);
    }
  });
}
