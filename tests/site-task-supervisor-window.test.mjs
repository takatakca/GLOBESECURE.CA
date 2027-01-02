import test from "node:test";
import assert from "node:assert/strict";
import { beginSupervisorTaskRead } from "../lib/site-task-window.mjs";
import { requestSiteTasks } from "../lib/site-task-transport.mjs";

const readAt = "2027-05-01T12:00:00.000Z";
const visibleUntil = "2027-05-01T12:00:05.000Z";
const assignment = { starts_at: "2027-05-01T10:00:00.000Z", ends_at: visibleUntil };
const task = { ...assignment, can_act: true, due_at: "2027-05-01T11:00:00.000Z" };
const directory = { tasks: [], assignments: [assignment] };
const queue = { tasks: [task], assignments: [] };

function read() {
  const time = { wall: 0, mono: 0 };
  const finish = beginSupervisorTaskRead({
    now: () => Date.parse(readAt) + 3_600_000 + time.wall,
    monotonic: () => 100 + time.mono
  });
  return { time, finish };
}

test("only an empty supervisor page needs no server clock or cutoff", () => {
  assert.equal(read().finish({ tasks: [], assignments: [] })(), Infinity);
  for (const data of [directory, queue]) {
    assert.equal(read().finish(data, readAt, visibleUntil)(), 5000);
    for (const invalid of [undefined, null, "", "2027-05-01T12:00:02Z", "2027-02-30T12:00:01.000Z"]) {
      assert.equal(read().finish(data, invalid, visibleUntil)(), 0);
      assert.equal(read().finish(data, readAt, invalid)(), 0);
    }
    assert.equal(read().finish(data, readAt, readAt)(), 0);
    assert.equal(read().finish(data, visibleUntil, readAt)(), 0);
  }
  for (const data of [null, {}, { tasks: [] }, { assignments: [] }, { tasks: [], assignments: null }]) {
    assert.equal(read().finish(data, readAt, visibleUntil)(), 0);
  }
});

test("each directory entry and actionable task bounds the entire supervisor page", () => {
  const early = "2027-05-01T12:00:04.999Z";
  for (const ends_at of [early, readAt, "invalid"]) {
    for (const data of [
      { tasks: [task], assignments: [assignment, { ...assignment, ends_at }] },
      { tasks: [task, { ...task, ends_at }], assignments: [assignment] }
    ]) assert.equal(read().finish(data, readAt, visibleUntil)(), 0);
  }
  assert.equal(read().finish({ ...queue, assignments: [assignment] }, readAt, early)(), 4999);
});

test("historical tasks can remain visible for fourteen Montréal calendar days across both DST changes", () => {
  for (const [end, cutoff] of [
    ["2027-03-07T17:00:00.000Z", "2027-03-21T16:00:00.000Z"],
    ["2027-10-31T16:00:00.000Z", "2027-11-14T17:00:00.000Z"]
  ]) {
    const at = delta => new Date(Date.parse(end) + delta).toISOString();
    const data = { assignments: [], tasks: [{
      starts_at: at(-3_600_000), due_at: end, ends_at: end, can_act: false
    }] };
    const server = at(1000);
    assert.equal(read().finish(data, server, cutoff)(), Date.parse(cutoff) - Date.parse(server));
    assert.equal(read().finish(data, server, at(15 * 86_400_000 + 1))(), 0);
  }
});

test("transit, sleep and clock corrections cannot extend the supervisor window", () => {
  const { time, finish } = read();
  time.wall = 100;
  time.mono = 500;
  const remaining = finish(queue, readAt, visibleUntil);
  assert.equal(remaining(), 4500);
  time.wall = 4000;
  assert.equal(remaining(), 1000);
  time.wall = -500;
  time.mono += 200;
  assert.equal(remaining(), 800);
  time.mono += 800;
  assert.equal(remaining(), 0);
  for (const key of ["wall", "mono"]) {
    for (const elapsed of [5001, NaN]) {
      const delayed = read();
      delayed.time[key] = elapsed;
      assert.equal(delayed.finish(directory, readAt, visibleUntil)(), 0);
    }
  }
});

test("the transport obtains supervisor visibility limits from response headers only", async () => {
  const data = { ...directory, readAt, visibleUntil };
  for (const headers of [
    { "X-Task-Read-At": readAt }, { "X-Task-Visible-Until": visibleUntil },
    { "X-Task-Read-At": readAt, "X-Task-Visible-Until": visibleUntil }
  ]) {
    const result = await requestSiteTasks("/api/supervision/tasks", null, new AbortController().signal,
      () => Response.json(data, { headers: { ...headers, "Cache-Control": "private, no-store" } }));
    assert.equal(result.kind, "page");
    assert.equal(result.readAt, headers["X-Task-Read-At"]);
    assert.equal(result.visibleUntil, headers["X-Task-Visible-Until"]);
    assert.equal(read().finish(result.data, result.readAt, result.visibleUntil)(),
      result.readAt && result.visibleUntil ? 5000 : 0);
  }
});
