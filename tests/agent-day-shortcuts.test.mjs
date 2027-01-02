import test from "node:test";
import assert from "node:assert/strict";
import { agendaDayChoices, agendaDayLinks } from "../lib/assignment-day.mjs";
import { agendaPath, validAgentAgenda } from "../lib/agent-agenda.mjs";
import { parseAssignmentPage } from "../lib/agent-assignment-page.mjs";

test("today follows the server instant at Montréal midnight in winter and summer", () => {
  for (const [checkedAt, today, previous, next] of [
    ["2027-01-01T04:59:59.999Z", "2026-12-31", "2026-12-30", "2027-01-01"],
    ["2027-01-01T05:00:00.000Z", "2027-01-01", "2026-12-31", "2027-01-02"],
    ["2027-07-01T03:59:59.999Z", "2027-06-30", "2027-06-29", "2027-07-01"],
    ["2027-07-01T04:00:00.000Z", "2027-07-01", "2027-06-30", "2027-07-02"]
  ]) {
    assert.deepEqual(agendaDayChoices(checkedAt), { today, previous, next });
    assert.deepEqual(agendaDayChoices(checkedAt, null), { today, previous, next });
  }
});

test("both ends of a 23 or 25 hour day have the same adjacent calendar days", () => {
  for (const [first, last, today, previous, next] of [
    ["2026-03-08T05:00:00.000Z", "2026-03-09T03:59:59.999Z", "2026-03-08", "2026-03-07", "2026-03-09"],
    ["2026-11-01T04:00:00.000Z", "2026-11-02T04:59:59.999Z", "2026-11-01", "2026-10-31", "2026-11-02"]
  ]) {
    for (const time of [first, last]) assert.deepEqual(agendaDayChoices(time), { today, previous, next });
    const midnight = new Date(Date.parse(last) + 1).toISOString();
    assert.equal(agendaDayChoices(midnight).today, next);
  }
});

const checkedAt = "2027-01-01T04:30:00.123Z";
test("the shortcuts identify today once and never carry an old cursor into a different day", () => {
  assert.deepEqual(agendaDayLinks(checkedAt), [
    { label: "Hier", date: "2026-12-30" }, { label: "Aujourd’hui", date: "2026-12-31" },
    { label: "Demain", date: "2027-01-01" }
  ]);
  for (const day of [null, "2026-12-30", "2026-12-31", "2027-01-01", "2028-02-29", "0001-01-01", "9999-12-31"]) {
    const links = agendaDayLinks(checkedAt, day);
    assert.equal(new Set(links.map(link => link.date)).size, links.length);
    assert.equal(links.filter(link => link.label.includes("Aujourd’hui")).length, 1);
    assert.equal(links.find(link => link.label.includes("Aujourd’hui")).date, "2026-12-31");
    for (const { date } of links) {
      const params = new URLSearchParams(agendaPath([null], date).split("?")[1]);
      assert.deepEqual(parseAssignmentPage(params), { after: null, updates: true, day: date });
      const page = { checked_at: checkedAt, assignments: [], updates: [], after: null, next_after: null,
        has_more_updates: false, day: date };
      assert.equal(validAgentAgenda(page, [null], date), true);
      assert.equal(validAgentAgenda({ ...page, after: "de3259ab-129f-4610-8301-000000000001" }, [null], date), false);
      if (date !== day) assert.equal(validAgentAgenda(page, [null], day), false);
    }
  }
  assert.deepEqual(agendaDayLinks(checkedAt, "2027-02-29"), []);
  assert.deepEqual(agendaDayLinks("0001-01-01T00:00:00.000Z"), []);
  assert.deepEqual(agendaDayLinks(null), []);
});

test("the selection moves the neighboring days independently of today and stops at the year limits", () => {
  for (const [day, previous, next] of [
    ["2028-02-28", "2028-02-27", "2028-02-29"],
    ["2028-02-29", "2028-02-28", "2028-03-01"],
    ["2100-03-01", "2100-02-28", "2100-03-02"],
    ["0099-12-31", "0099-12-30", "0100-01-01"],
    ["0001-01-01", null, "0001-01-02"],
    ["9999-12-31", "9999-12-30", null]
  ]) {
    assert.deepEqual(agendaDayChoices(checkedAt, day), { today: "2026-12-31", previous, next });
  }
});

test("invalid server timestamps and selections cannot silently fall back to a different day", () => {
  for (const value of [null, undefined, Date.parse(checkedAt), new Date(checkedAt), [checkedAt], "",
    "2027-01-01T04:30:00Z", "2027-01-01T04:30:00.123+00:00", "2027-01-01T04:30:00.1234Z",
    "2027-02-29T04:30:00.123Z", "2027-01-01T24:00:00.000Z", "0000-01-01T12:00:00.000Z"]) {
    assert.equal(agendaDayChoices(value, "2027-01-01"), null);
  }
  for (const day of ["", " 2027-01-01", "2027-01-1", "2027-02-29", "0000-01-01", "10000-01-01",
    checkedAt, ["2027-01-01"], 20270101, false, {}]) {
    assert.equal(agendaDayChoices(checkedAt, day), null);
  }
});
