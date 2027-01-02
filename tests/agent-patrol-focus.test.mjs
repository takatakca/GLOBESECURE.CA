import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { patrolPageParams, validPatrolPage } from "../lib/agent-patrol.mjs";
import { watchAgentPatrol } from "../lib/agent-patrol-watch.mjs";

const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const parse = query => patrolPageParams(new URLSearchParams(query));
const due = {
  id: id(1), checkpoint_label: "Entrée", site_name: "Site test", assignment_title: "Quart du matin",
  due_at: "2026-11-01T06:30:00.000Z", grace_minutes: 15, visit_at: null, display_status: "due"
};
const plain = { checked_at: due.due_at, plans: [due], after: null, next_after: null };
const card = { ...due, valid_for_ms: 900001 };
const focused = { ...plain, focus: "due", plans: [card] };

test("only paged patrol requests accept a single explicit due filter", () => {
  assert.deepEqual(parse(""), { legacy: true, after: null });
  assert.deepEqual(parse("view=page"), { legacy: false, after: null });
  assert.deepEqual(parse("view=page&focus=due"), { legacy: false, after: null, focus: "due" });
  assert.deepEqual(parse("after=" + id(2) + "&focus=due&view=page"),
    { legacy: false, after: id(2), focus: "due" });
  assert.deepEqual(parse("view=page&focus=due&after=" + id(2).toUpperCase()),
    { legacy: false, after: id(2), focus: "due" });
  for (const query of ["focus=due", "view=page&focus=", "view=page&focus=overdue", "view=page&focus=Due",
    "view=page&focus=due&%66ocus=due", "view=page&focus=due&after=bad", "view=page&focus=due&agent=other"]) {
    assert.equal(parse(query), null, query);
  }
});

test("the exact filter must be echoed even on an empty last page", () => {
  assert.ok(validPatrolPage(plain, []));
  assert.ok(validPatrolPage(focused, [], "due"));
  assert.equal(validPatrolPage(plain, [], ""), false);
  assert.equal(validPatrolPage({ ...plain, focus: "all" }, [], "all"), false);
  assert.equal(validPatrolPage({ ...focused, after: due.id }, [due.id], "due"), false);
  for (const plans of [[], [card]]) {
    for (const path of [[], [id(2).toUpperCase()]]) {
      const page = { ...plain, plans, after: path.length ? id(2) : null };
      const selected = { ...page, focus: "due" };
      const complete = { ...page, plans: plans.length ? [due] : [] };
      assert.ok(validPatrolPage(complete, path));
      assert.ok(validPatrolPage(selected, path, "due"));
      assert.equal(validPatrolPage({ ...selected, after: id(3) }, path, "due"), false);
      assert.equal(validPatrolPage(page, path, "due"), false);
      assert.equal(validPatrolPage({ ...complete, focus: "due" }, path, null), false);
      for (const focus of ["", null, "overdue", ["due"]]) {
        assert.equal(validPatrolPage({ ...page, focus }, path, "due"), false);
        assert.equal(validPatrolPage({ ...complete, focus }, path), false);
      }
    }
  }
});

test("only due cards require a positive integer lifetime and every card is checked", () => {
  assert.equal(validPatrolPage({ ...plain, plans: [card] }, []), false);
  assert.equal(validPatrolPage({ ...focused, plans: [due] }, [], "due"), false);
  const check = other => validPatrolPage({ ...focused, plans: [card, { ...other, id: id(2) }] }, [], "due");
  assert.ok(check({ ...card, valid_for_ms: 1 }));
  assert.equal(check(due), false);
  for (const valid_for_ms of [undefined, null, true, "1", 0, -1, 1.5, NaN, Infinity, 900002]) {
    assert.equal(check({ ...card, valid_for_ms }), false);
  }
});

test("the exclusive deadline follows the due time and includes the final grace millisecond", () => {
  for (const grace_minutes of [5, 15, 120]) {
    const grace = grace_minutes * 60000;
    const check = (offset, valid_for_ms) => validPatrolPage({
      ...focused, checked_at: new Date(Date.parse(due.due_at) + offset).toISOString(),
      plans: [{ ...card, grace_minutes, valid_for_ms }]
    }, [], "due");
    assert.equal(check(-600000, 600000), false);
    assert.equal(check(-600000, 600001), true);
    assert.equal(check(-600000, 600000 + grace + 1), true);
    assert.equal(check(-600000, 600000 + grace + 2), false);
    assert.equal(check(grace, 1), true);
    assert.equal(check(grace, 2), false);
  }
});

test("one otherwise valid non-due plan invalidates the entire focused page", () => {
  for (const change of [
    { display_status: "overdue", due_at: "2026-11-01T06:14:59.999Z" },
    { display_status: "upcoming", due_at: "2026-11-01T06:40:00.001Z" },
    { display_status: "completed", visit_at: due.due_at }, { display_status: "suspended" }
  ]) {
    const other = { ...due, id: id(2), ...change };
    const plans = other.due_at < due.due_at ? [other, due] : [due, other];
    assert.ok(validPatrolPage({ ...plain, plans }, []));
    const timed = plans.map(plan => ({ ...plan, valid_for_ms: card.valid_for_ms }));
    assert.equal(validPatrolPage({ ...focused, plans: timed }, [], "due"), false);
  }
});

test("the watcher keeps the filter on refresh and rejects an unconfirmed response", async () => {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  let refresh;
  win.setTimeout = () => 1;
  win.clearTimeout = () => {};
  win.setInterval = fn => { refresh = fn; return 2; };
  win.clearInterval = () => { refresh = null; };
  const calls = [], results = [];
  const dispose = watchAgentPatrol([], result => results.push(result), {
    doc, win, focus: "due",
    request(url, options) {
      calls.push([url, options.method]);
      return Response.json(calls.length === 1 ? focused : plain);
    }
  });
  try {
    await settle();
    assert.deepEqual(results.at(-1), { page: focused });
    refresh();
    await settle();
    const request = ["/api/agent/patrol/schedule?view=page&focus=due", "GET"];
    assert.deepEqual(calls, [request, request]);
    assert.deepEqual(Object.keys(results.at(-1)), ["error"]);
    assert.match(results.at(-1).error, /\S/);
    assert.equal(results.filter(value => value?.page).length, 1);
  } finally { dispose(); }
});
