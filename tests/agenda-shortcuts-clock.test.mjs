import test from "node:test";
import assert from "node:assert/strict";
import { planAgendaPage } from "../lib/agenda-duration.mjs";

const hour = 3_600_000;
const shift = (starts_at, ends_at) => ({ status: "scheduled", starts_at, ends_at });
const planned = (phase, totalMs, dayMs = null) => ({ phase, totalMs, dayMs });

test("each Montréal 01:30 starts a different assignment, with no overlap at the handoff", () => {
  const first = "2026-11-01T05:30:00.000Z";
  const second = "2026-11-01T06:30:00.000Z";
  const last = "2026-11-01T07:30:00.000Z";
  const assignments = [shift(first, second), shift(second, last)];
  for (const [checked_at, currentIndex, nextIndex, phases] of [
    ["2026-11-01T05:29:59.999Z", -1, 0, ["upcoming", "upcoming"]],
    [first, 0, 1, ["current", "upcoming"]],
    ["2026-11-01T06:29:59.999Z", 0, 1, ["current", "upcoming"]],
    [second, 1, -1, ["past", "current"]],
    [last, -1, -1, ["past", "past"]]
  ]) {
    assert.deepEqual(planAgendaPage({ checked_at, assignments }), {
      planned: phases.map(phase => planned(phase, hour)), currentIndex, nextIndex
    });
  }
});

test("the spring clock jump does not add an hour or skip the next assignment during a break", () => {
  const assignments = [
    shift("2026-03-08T06:45:00.000Z", "2026-03-08T07:15:00.000Z"),
    shift("2026-03-08T07:30:00.000Z", "2026-03-08T08:30:00.000Z")
  ];
  assert.deepEqual(planAgendaPage({ assignments, checked_at: "2026-03-08T07:00:00.000Z" }), {
    planned: [planned("current", hour / 2), planned("upcoming", hour)], currentIndex: 0, nextIndex: 1
  });
  assert.deepEqual(planAgendaPage({ assignments, checked_at: assignments[0].ends_at }), {
    planned: [planned("past", hour / 2), planned("upcoming", hour)], currentIndex: -1, nextIndex: 1
  });
});

test("an overnight shift keeps its current shortcut on either date with the selected day's share", () => {
  const overnight = shift("2027-01-01T04:30:00.000Z", "2027-01-01T06:30:00.000Z");
  const checked_at = "2027-01-01T05:00:00.000Z";
  const previous = { day: "2026-12-31", checked_at, assignments: [overnight] };
  assert.deepEqual(planAgendaPage(previous, previous.day), {
    planned: [planned("current", 2 * hour, hour / 2)], currentIndex: 0, nextIndex: -1
  });
  const next = shift(overnight.ends_at, "2027-01-01T07:30:00.000Z");
  const today = { day: "2027-01-01", checked_at, assignments: [overnight, next] };
  assert.deepEqual(planAgendaPage(today, today.day), {
    planned: [planned("current", 2 * hour, 1.5 * hour), planned("upcoming", hour, hour)],
    currentIndex: 0, nextIndex: 1
  });
});
