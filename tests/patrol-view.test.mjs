import test from "node:test";
import assert from "node:assert/strict";
import { overdueDuration, patrolView, reportTime } from "../lib/patrol-view.mjs";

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

test("longest overdue sorts by the end of grace before paging and preserves ties across pages", () => {
  const row = (id, minute, grace_minutes, display_status = "overdue") => Object.freeze({
    id, due_at: new Date(Date.UTC(2027, 0, 1, 12, minute)).toISOString(), grace_minutes, display_status
  });
  const excluded = [row("s1", 0, 15, "suspended"), row("s2", 1, 5, "suspended"),
    row("moved", 2, 5, "reschedule")];
  const longGrace = row("long-grace", 3, 100);
  const middle = Array.from({ length: 23 }, (_, i) => row(String(i), i + 4, 40));
  const firstTie = row("z", 27, 40);
  const secondTie = row("a", 32, 35);
  const shortGrace = row("short-grace", 33, 5);
  const original = [longGrace, ...middle, firstTie, secondTie, shortGrace];
  const report = Object.freeze([...excluded, ...original]);
  const expected = { all: 30, overdue: 27, suspended: 2, reschedule: 1,
    due: 0, upcoming: 0, completed: 0, cancelled: 0 };
  assert.deepEqual(patrolView(report, "overdue", 1, "longest"), {
    rows: [shortGrace, ...middle, firstTie], counts: expected, total: 27, page: 1, pages: 2, first: 1, last: 25
  });
  assert.deepEqual(patrolView(report, "overdue", 2, "longest"), {
    rows: [secondTie, longGrace], counts: expected, total: 27, page: 2, pages: 2, first: 26, last: 27
  });
  assert.deepEqual(patrolView(report, "overdue").rows, original.slice(0, 25));
  assert.deepEqual(patrolView(report, "overdue", 2).rows, original.slice(25));
  assert.deepEqual(patrolView(report).rows, report.slice(0, 25));
  assert.deepEqual(patrolView(report, "all", 1, "longest"), patrolView(report));
  assert.deepEqual(patrolView(report, "suspended", 1, "longest").rows, excluded.slice(0, 2));
  assert.deepEqual(report, [...excluded, ...original]);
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

test("delays start after the inclusive grace end and count only complete elapsed minutes", () => {
  const plan = { display_status: "overdue", due_at: "2026-11-01T05:15:00.875Z", grace_minutes: 15 };
  const end = Date.parse(plan.due_at) + plan.grace_minutes * 60000;
  for (const [offset, label] of [
    [-1, null], [0, null], [1, "moins d’une minute"], [59999, "moins d’une minute"],
    [60000, "1 min"], [3599999, "59 min"], [3600000, "1 h"], [65 * 60000, "1 h 05 min"],
    [25 * 3600000, "25 h"]
  ]) assert.equal(overdueDuration(plan, new Date(end + offset).toISOString()), label);
  assert.equal(overdueDuration(plan, "invalid"), null);
  for (const display_status of states.filter(s => s !== "overdue")) {
    assert.equal(overdueDuration({ ...plan, display_status }, "2026-11-02T06:30:00.875Z"), null);
  }
});

test("one real hour elapses across each Montréal clock change", () => {
  for (const [due_at, checkedAt] of [
    ["2026-11-01T05:15:00.000Z", "2026-11-01T06:30:00.000Z"],
    ["2026-03-08T06:15:00.000Z", "2026-03-08T07:30:00.000Z"]
  ]) {
    assert.equal(overdueDuration({ display_status: "overdue", due_at, grace_minutes: 15 }, checkedAt), "1 h");
  }
});
