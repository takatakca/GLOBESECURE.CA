import assert from "node:assert/strict";
import test from "node:test";
import { planAgendaPage } from "../lib/agenda-duration.mjs";

const checked_at = "2027-01-02T12:00:00.000Z";
const shift = (start, end, status = "scheduled") => ({
  title: "Quart de jour", site_label: "Hall", status,
  starts_at: "2027-01-02T" + start + ":00:00.000Z",
  ends_at: "2027-01-02T" + end + ":00:00.000Z",
});
const none = { planned: [], currentIndex: -1, nextIndex: -1 };

test("no shortcuts remain for withdrawn, empty or inconsistent pages, even with global notices", () => {
  const page = { checked_at, assignments: [], updates: [shift(11, 13), shift(13, 14)] };
  for (const data of [null, undefined, page, { ...page, assignments: null },
    { ...page, assignments: [shift(11, 13), null] },
    { ...page, assignments: [shift(11, 13)], checked_at: "invalid" },
    { ...page, assignments: [shift(11, 13)], day: "2027-01-02" }
  ]) assert.deepEqual(planAgendaPage(data), none);
  assert.deepEqual(planAgendaPage({ ...page, assignments: [shift(11, 13)] }, "2027-01-02"), none);
});

test("indices address the original cards, skipping past and cancelled duties without filtering the grid", () => {
  const page = {
    checked_at, assignments: [
      shift(10, 11), shift(11, 13, "cancelled"), shift(12, 13),
      shift(13, 14, "cancelled"), shift(14, 15), shift(15, 16),
    ],
    updates: [shift(13, 14)],
  };
  const targets = planAgendaPage(page);
  assert.equal(targets.currentIndex, 2);
  assert.equal(targets.nextIndex, 4);
  assert.deepEqual(targets.planned.map(plan => plan.phase),
    ["past", "cancelled", "current", "cancelled", "upcoming", "upcoming"]);
  const refreshed = planAgendaPage({ ...page, assignments: [shift(10, 11), shift(12, 13, "cancelled")] });
  assert.equal(refreshed.currentIndex, -1);
  assert.equal(refreshed.nextIndex, -1);
});
