import test from "node:test";
import assert from "node:assert/strict";
import { agentHistoryEntries } from "../lib/agent-history.mjs";
import { reviewPage } from "../lib/timesheet-review.mjs";
import { timesheetPeriod } from "../lib/timesheets.mjs";

const period = timesheetPeriod("2024-02-29", "2024-03-01", Date.parse("2024-03-05T12:00:00Z"));
const dates = { start: period.startDay, end: period.endDay };
const read = entries => agentHistoryEntries({ period: dates, entries }, period);
const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const at = ms => new Date(Date.parse(period.start) + ms).toISOString();
const hour = 3_600_000;
const row = { id: id(1), started_at: at(0), stopped_at: at(hour), hours: 1, review_status: "unreviewed" };

test("agent history uses the exact requested UTC days and contains no supervisor fields", () => {
  const empty = [];
  assert.equal(read(empty), empty);
  const payload = { period: dates, entries: [row] };
  for (const invalid of [
    null, [], {}, { entries: [row] }, { ...payload, entries: null }, { ...payload, next_after: null },
    { ...payload, period: { ...dates, start: dates.end } }, { ...payload, period: { ...dates, end: dates.start } },
    { ...payload, period: { ...dates, until: period.until } }
  ]) assert.equal(agentHistoryEntries(invalid, period), null);
  for (const key of ["agent_sub", "review_version", "reviewer_sub", "note", "tenant_id", "extra"]) {
    assert.equal(read([{ ...row, [key]: "synthetic" }]), null, key);
  }
  for (const key of Object.keys(row)) {
    const partial = { ...row };
    delete partial[key];
    assert.equal(read([partial]), null, key);
  }
});

test("the start selects an overnight shift and newer starts must come first", () => {
  const end = 48 * hour;
  const overnight = { ...row, id: id(2), started_at: at(end - 1), stopped_at: at(end + hour - 1) };
  const entries = [overnight, row];
  assert.equal(read(entries), entries);
  assert.equal(read([row, overnight]), null);
  for (const offset of [-1, end]) {
    assert.equal(read([{ ...row, started_at: at(offset), stopped_at: at(offset + hour) }]), null);
  }
  assert.equal(read([{ ...row, stopped_at: at(-1), hours: 0 }]), null);
  const march = { ...row, started_at: at(24 * hour), stopped_at: at(25 * hour) };
  for (const key of ["started_at", "stopped_at"]) {
    const stamp = march[key];
    for (const value of [null, stamp.replace(".000Z", "Z"), stamp.replace("Z", "+00:00"),
      stamp.replace("2024-03-01", "2024-02-30")]) {
      assert.equal(read([{ ...march, [key]: value }]), null, key);
    }
  }
});

test("reported hours match the duration to hundredths with a small database rounding allowance", () => {
  const shift = (ms, hours) => [{ ...row, stopped_at: at(ms), hours }];
  for (const entries of [shift(0, 0), shift(29 * 36_000, 0.29), shift(hour + 18_000, 1),
    shift(hour + 18_000, 1.01), shift(hour + 18_003, 1), shift(hour + 17_997, 1.01)]) {
    assert.equal(read(entries), entries);
  }
  assert.equal(read(shift(hour + 18_004, 1)), null);
  assert.equal(read(shift(hour + 17_996, 1.01)), null);
  for (const hours of [-1, NaN, Infinity, "1", null, 1.001, 1.01]) assert.equal(read(shift(hour, hours)), null);
});

test("a malformed, duplicated or noncanonical shift invalidates the whole report", () => {
  for (const invalid of [null, row, { ...row, id: id(2), review_status: "pending" },
    ...["bad", id(2).toUpperCase(), "00000000-0000-0000-0000-000000000000", [id(2)]].map(id => ({ ...row, id }))]) {
    assert.equal(read([row, invalid]), null);
  }
});

test("500 tied shifts paginate by 50 without changing identities or omitting filtered entries", () => {
  const statuses = ["unreviewed", "approved", "revoked"];
  const rows = Object.freeze(Array.from({ length: 500 }, (_, i) => Object.freeze({
    ...row, id: id(500 - i), review_status: statuses[i % 3]
  })));
  const entries = read(rows);
  assert.equal(entries, rows);
  assert.equal(read([...rows, { ...row, id: id(0) }]), null);
  for (const filter of ["all", ...statuses]) {
    const expected = rows.filter(item => filter === "all" || item.review_status === filter);
    let seen = 0;
    const pages = Math.ceil(expected.length / 50);
    for (let i = 1; i <= pages; i++) {
      const page = reviewPage(entries, filter, i);
      assert.equal(page.pages, pages);
      assert.equal(page.total, expected.length);
      assert.equal(page.entries.length, Math.min(50, expected.length - seen));
      for (const item of page.entries) assert.equal(item, expected[seen++]);
    }
    assert.equal(seen, expected.length);
  }
});
