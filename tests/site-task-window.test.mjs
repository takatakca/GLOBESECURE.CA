import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { beginAgentTaskRead, watchTaskWindow } from "../lib/site-task-window.mjs";
import { requestAgentProgress, requestSiteTasks } from "../lib/site-task-transport.mjs";
import { interruptTaskPanel } from "../lib/site-task-suspension.mjs";

const readAt = "2027-05-01T12:00:00.000Z";
const task = {
  starts_at: "2027-05-01T11:00:00.000Z", ends_at: "2027-05-01T12:00:05.000Z",
  due_at: "2027-05-01T11:45:00.000Z", overdue: true
};

function read() {
  const time = { wall: 0, mono: 0 };
  const finish = beginAgentTaskRead({
    now: () => Date.parse(readAt) + 3_600_000 + time.wall,
    monotonic: () => 100 + time.mono
  });
  return { time, finish };
}

test("an overdue task remains visible until the earliest assignment end, including time spent reading", () => {
  const { time, finish } = read();
  time.wall = 700;
  time.mono = 950;
  const remaining = finish([{ ...task, ends_at: "2027-05-01T13:00:00.000Z" }, task], readAt);
  assert.equal(remaining(), 4050);
  time.wall = 3600;
  time.mono = 1200;
  assert.equal(remaining(), 1400);
  time.wall = 4999;
  assert.equal(remaining(), 1);
  time.wall = 5000;
  assert.equal(remaining(), 0);
  time.wall = 1200;
  assert.equal(remaining(), 0);
});

test("a clock rollback cannot extend the window or revive an expired read", () => {
  const { time, finish } = read();
  const remaining = finish([task], readAt);
  time.wall = 4000;
  time.mono = 1000;
  assert.equal(remaining(), 1000);
  time.wall = -500;
  time.mono = 1100;
  assert.equal(remaining(), 900);
  time.mono = 5001;
  assert.equal(remaining(), 0);
  const delayed = read();
  delayed.time.wall = 5001;
  assert.equal(delayed.finish([task], readAt)(), 0);
});

test("empty lists have no deadline and invalid clocks or assignment windows fail closed", () => {
  assert.equal(read().finish([], readAt)(), Infinity);
  for (const timestamp of [null, "invalid", "2027-05-01T12:00:00Z", "2027-02-30T12:00:00.000Z"]) {
    assert.equal(read().finish([task], timestamp)(), 0);
  }
  for (const change of [
    { starts_at: "invalid" }, { ends_at: "bad" }, { ends_at: readAt },
    { starts_at: task.ends_at }, { starts_at: "2027-05-01T12:00:01.000Z", due_at: task.ends_at },
    { ends_at: "2027-05-01T10:59:59.999Z" }
  ]) assert.equal(read().finish([task, { ...task, ...change }], readAt)(), 0);
  for (const key of ["wall", "mono"]) {
    const { time, finish } = read();
    time[key] = NaN;
    assert.equal(finish([task], readAt)(), 0);
  }
});

function watch(ms) {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  const timers = new Map();
  let id = 0;
  const clock = {
    setTimeout(fn, delay) { timers.set(id, { fn, delay }); return id++; },
    clearTimeout(handle) { timers.delete(handle); }
  };
  const state = { ms, expired: 0 };
  const stop = watchTaskWindow(() => state.ms, () => { state.expired++; }, { clock, doc, win });
  const focus = () => win.dispatchEvent(new Event("focus"));
  const show = () => win.dispatchEvent(new Event("pageshow"));
  const visible = () => doc.dispatchEvent(new Event("visibilitychange"));
  const resume = () => doc.dispatchEvent(new Event("resume"));
  function cleanup() {
    stop();
    assert.equal(timers.size, 0);
    assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
    assert.equal(getEventListeners(doc, "resume").length, 0);
    assert.equal(getEventListeners(win, "focus").length, 0);
    assert.equal(getEventListeners(win, "pageshow").length, 0);
  }
  return { state, timers, focus, show, visible, resume, cleanup };
}

test("an already expired list is withdrawn immediately and an empty list needs no timer", () => {
  for (const ms of [0, Infinity]) {
    const run = watch(ms);
    assert.equal(run.state.expired, ms === 0 ? 1 : 0);
    assert.equal(run.timers.size, 0);
    run.cleanup();
  }
});

test("an early timer rechecks the remaining duration before withdrawing the page", () => {
  const run = watch(250);
  const [{ fn }] = run.timers.values();
  run.timers.clear();
  run.state.ms = 15;
  fn();
  assert.equal(run.state.expired, 0);
  assert.deepEqual([...run.timers.values()].map(timer => timer.delay), [15]);
  run.cleanup();
});

test("timer, focus and visibility each withdraw an expired list once, even with a queued callback", () => {
  for (const event of ["timer", "focus", "visible", "show", "resume", "cleanup"]) {
    const run = watch(250);
    const [{ fn, delay }] = run.timers.values();
    assert.equal(delay, 250);
    run.state.ms = 0;
    if (event === "timer") {
      run.timers.clear();
      fn();
    } else run[event]();
    const expected = event === "cleanup" ? 0 : 1;
    assert.equal(run.state.expired, expected);
    fn();
    run.focus();
    run.visible();
    assert.equal(run.state.expired, expected);
    run.cleanup();
  }
});

test("the agent read clock is transport metadata and cannot come from a task field", async () => {
  const data = { tasks: [task], readAt };
  for (const headers of [{}, { "X-Task-Read-At": readAt }, { "X-Task-Read-At": "invalid" }]) {
    const result = await requestSiteTasks("/api/agent/tasks", null, new AbortController().signal,
      () => Response.json(data, { headers: { ...headers, "Cache-Control": "private, no-store" } }));
    assert.equal(result.kind, "page");
    assert.equal(result.readAt, headers["X-Task-Read-At"]);
    assert.equal(read().finish(result.data.tasks, result.readAt)(), result.readAt === readAt ? 5000 : 0);
  }
});

test("an expiring page hides the panel and leaves an outstanding acknowledgement uncertain", async () => {
  const request = new AbortController();
  const panel = {
    locked: { current: false }, writing: { current: true },
    contents: { current: { hidden: false } }, request: { current: request }
  };
  const late = Promise.withResolvers();
  const calls = [];
  const displayed = { ...task, id: "123e4567-e89b-42d3-a456-426614174001", version: 1,
    title: "Portail", instructions: "Vérifier le portail.", status: "pending", can_act: true,
    shift_id: "123e4567-e89b-42d3-a456-426614174002", shift_started_at: task.starts_at };
  const change = { action: "acknowledge", taskId: displayed.id, version: 1, shiftId: displayed.shift_id };
  const write = requestAgentProgress(change, [displayed], request.signal,
    (_, options) => { calls.push(options.method); return late.promise; });
  const win = new EventTarget();
  const { time, finish } = read();
  let uncertain = false;
  const stop = watchTaskWindow(finish([task], readAt), () => {
    uncertain = interruptTaskPanel(panel);
  }, { doc: new EventTarget(), win });
  time.wall = 6000;
  win.dispatchEvent(new Event("focus"));
  assert.equal(uncertain, true);
  assert.equal(panel.contents.current.hidden, true);
  assert.equal(panel.locked.current, true);
  assert.deepEqual(await write, { kind: "aborted" });
  const receipt = Response.json({ task }, { headers: { "Cache-Control": "private, no-store" } });
  late.resolve(receipt);
  await late.promise;
  assert.equal(receipt.bodyUsed, false);
  assert.deepEqual(calls, ["POST"]);
  stop();
});
