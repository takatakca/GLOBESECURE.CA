import test from "node:test";
import assert from "node:assert/strict";
import { loadTaskHistory } from "../lib/site-task-history-load.mjs";
import { interruptTaskPanel } from "../lib/site-task-suspension.mjs";
import { requestSiteTasks } from "../lib/site-task-transport.mjs";

const taskId = "ef429fc2-1dc7-406d-9143-4e08519dbbb6";
const headers = { "Cache-Control": "private, no-store" };
const query = { taskId, version: 2, status: "pending", before: "2.revise" };
const page = {
  ...query, has_more: false,
  events: [{
    version: 1, action: "create", actor_sub: "supervisor", title: "Entrée du site",
    instructions: "Vérifier la porte.", proof: "",
    due_at: "2027-04-01T20:00:00.000Z", created_at: "2027-04-01T10:00:00.000Z"
  }]
};
const context = {
  agent: "agent",
  anchor: { ...page.events[0], version: 2, action: "revise", title: "Portail secondaire" }
};

function read(reply, owner = new AbortController()) {
  const calls = [];
  let denied = 0;
  const clock = {
    setTimeout(callback) { this.expire = callback; return 0; },
    clearTimeout() { this.expire = null; }
  };
  const result = loadTaskHistory(query, owner.signal, {
    ...context, clock,
    request(url, options) { calls.push({ url, options }); return reply(); },
    onDenied() { denied++; }
  });
  return { result, calls, clock, owner, get denied() { return denied; } };
}

test("history publishes only a validated page for the requested task and boundary", async () => {
  const run = read(() => Response.json(page, { headers }));
  assert.deepEqual(await run.result, { page });
  assert.equal(run.denied, 0);
  assert.equal(run.calls.length, 1);
  const [{ url, options }] = run.calls;
  const target = new URL(url, "https://fixture.invalid");
  assert.equal(target.pathname, "/api/supervision/tasks");
  assert.deepEqual(Object.fromEntries(target.searchParams),
    { history: taskId, version: "2", status: "pending", before: "2.revise" });
  assert.equal(options.method ?? "GET", "GET");
  assert.equal(options.cache, "no-store");
  assert.equal(run.clock.expire, null);
});

test("denied or missing history withdraws access once, while a conflict only marks the task stale", async () => {
  for (const status of [401, 403, 404, 409]) {
    const response = Response.json(page, { status });
    const run = read(() => response);
    assert.deepEqual(await run.result, status === 409 ? { stale: true } : null);
    assert.equal(run.denied, status === 409 ? 0 : 1);
    assert.equal(response.bodyUsed, false);
    assert.equal(run.calls.length, 1);
  }
});

test("invalid history and transport failures produce only a read error", async () => {
  for (const reply of [
    () => Response.json(page),
    () => Response.json({ ...page, before: "1.acknowledge" }, { headers }),
    () => Response.json({ ...page, events: [] }, { headers }),
    () => Response.json(page, { headers: { ...headers, "Content-Range": "bytes 0-3/12" } }),
    () => Response.json(page, { status: 503 }),
    () => { throw new Error("private fixture"); }
  ]) {
    const run = read(reply);
    assert.deepEqual(await run.result, { error: true });
    assert.equal(run.denied, 0);
    assert.equal(run.calls.length, 1);
  }
});

test("retiring a history read prevents late publication or withdrawal of newer access", async () => {
  const owner = new AbortController();
  owner.abort();
  const retired = read(() => Response.json(page, { headers }), owner);
  assert.equal(await retired.result, null);
  assert.equal(retired.calls.length, 0);
  for (const status of [200, 401, 403, 404, 409]) {
    const late = Promise.withResolvers();
    const started = Promise.withResolvers();
    const run = read(() => { started.resolve(); return late.promise; });
    await started.promise;
    run.owner.abort();
    assert.equal(await run.result, null);
    assert.equal(run.calls[0].options.signal.aborted, true);
    const response = Response.json(page, { status, headers });
    late.resolve(response);
    await late.promise;
    assert.equal(response.bodyUsed, false);
    assert.equal(run.denied, 0);
    assert.equal(run.calls.length, 1);
  }
});

test("a denied history interrupts a concurrent write without interpreting its late receipt", async () => {
  const owner = new AbortController();
  const panel = {
    request: { current: owner }, writing: { current: true },
    contents: { current: { hidden: false } }, locked: { current: false }
  };
  const methods = [];
  const late = Promise.withResolvers();
  const request = (_, options) => {
    methods.push(options.method ?? "GET");
    return options.method === "POST" ? late.promise : new Response(null, { status: 403 });
  };
  const change = { action: "revise", taskId, version: 2, expectedStatus: "pending", title: "Nouveau titre",
    instructions: "Vérifier la porte à l’entrée.", dueAt: "2027-04-01T21:00:00.000Z" };
  const write = requestSiteTasks("/api/supervision/tasks", change, owner.signal, request);
  let uncertain = false;
  const result = await loadTaskHistory(query, new AbortController().signal, {
    ...context, request, onDenied() { uncertain = interruptTaskPanel(panel); }
  });
  assert.equal(result, null);
  assert.equal(uncertain, true);
  assert.equal(panel.locked.current, true);
  assert.equal(panel.contents.current.hidden, true);
  assert.deepEqual(await write, { kind: "aborted" });
  const receipt = Response.json({ task: { id: taskId, version: 3, title: change.title,
    instructions: change.instructions, due_at: change.dueAt, status: "pending", proof: "" } }, { headers });
  late.resolve(receipt);
  await late.promise;
  assert.equal(receipt.bodyUsed, false);
  assert.deepEqual(methods, ["POST", "GET"]);
});
