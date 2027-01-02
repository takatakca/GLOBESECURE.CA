import test from "node:test";
import assert from "node:assert/strict";
import { patrolView, reportTime } from "../lib/patrol-view.mjs";

const states = ["upcoming", "due", "overdue", "completed", "cancelled", "suspended", "reschedule"];
const plans = Object.freeze(Array.from({ length: 200 }, (_, i) =>
  Object.freeze({ id: String(i), display_status: states[i % states.length] })));
const counts = {
  all: 200, upcoming: 29, due: 29, overdue: 29, completed: 29, cancelled: 28, suspended: 28, reschedule: 28
};

test("the full report spans eight pages of 25 in original order", () => {
  assert.deepEqual(patrolView(plans), {
    rows: plans.slice(0, 25), counts, total: 200, page: 1, pages: 8, first: 1, last: 25
  });
  assert.deepEqual(patrolView(plans, "all", 99), {
    rows: plans.slice(175), counts, total: 200, page: 8, pages: 8, first: 176, last: 200
  });
  const all = Array.from({ length: 8 }, (_, i) => patrolView(plans, "all", i + 1).rows).flat();
  assert.deepEqual(all, plans);
  for (const page of [-1, 0, 3.5, "2", NaN, Infinity]) {
    assert.deepEqual(patrolView(plans, "all", page), patrolView(plans));
  }
});

test("each status filters before paging and retains counts across the whole report", () => {
  for (const status of states) {
    const matching = plans.filter(row => row.display_status === status);
    assert.deepEqual(patrolView(plans, status).rows, matching.slice(0, 25));
    assert.deepEqual(patrolView(plans, status, 2), {
      rows: matching.slice(25), counts, total: counts[status], page: 2, pages: 2, first: 26, last: counts[status]
    });
  }
  assert.deepEqual(patrolView(plans, "unknown", 2), {
    rows: [], counts, total: 0, page: 1, pages: 1, first: 0, last: 0
  });
});

test("a refresh clamps the selected page when a status drops from 26 to 25 to zero", () => {
  const due = plans.filter(row => row.display_status === "due");
  for (const [size, page, first] of [[26, 2, 26], [25, 1, 1], [0, 1, 0]]) {
    const view = patrolView([...due.slice(0, size), plans[0]], "due", 2);
    assert.deepEqual(view.rows, due.slice((page - 1) * 25, size));
    assert.deepEqual([view.page, view.pages, view.first, view.last, view.total], [page, page, first, size, size]);
    assert.equal(view.counts.all, size + 1);
  }
  assert.deepEqual(patrolView([]), {
    rows: [], counts: Object.fromEntries(["all", ...states].map(key => [key, 0])),
    total: 0, page: 1, pages: 1, first: 0, last: 0
  });
});

test("the two Montréal 01:30 times show their respective UTC offsets", () => {
  const early = reportTime("2026-11-01T05:30:00.000Z");
  const late = reportTime("2026-11-01T06:30:00.000Z");
  for (const label of [early, late]) assert.match(label, /\b0?1\s*(?:h|:)\s*30\b/);
  assert.match(early, /(?:UTC|GMT)\s*[-−]0?4\b/);
  assert.match(late, /(?:UTC|GMT)\s*[-−]0?5\b/);
  assert.notEqual(early, late);
});
