import test from "node:test";
import assert from "node:assert/strict";
import { summarizeRelease } from "../lib/release-summary.mjs";

const expected = "a".repeat(40);
const from = "2028-02-29T23:59:58.123Z";
const at = (slot, ms = 0) => new Date(Date.parse(from) + slot * 1000 + ms).toISOString();
const options = slots => ({ from, to: at(slots), stepSeconds: 1, expected, intervals: true });
const span = (start, end) => ({ from: at(start), to: at(end), slots: end - start });
const absent = { runs: 0, longest: null, latest: null };

function check(slot, reason = "match", ms = 0) {
  const checkedAt = at(slot, ms);
  const row = { url: "https://globesecure.ca/api/health", checkedAt, reason, verified: false };
  if (reason === "timeout") return { ...row, available: false };
  const available = { ...row, available: true, status: 200, expected, timestamp: checkedAt };
  if (reason === "missing_release") return available;
  return { ...available, verified: reason === "match", release: reason === "match" ? expected : "b".repeat(40) };
}

test("intervals are opt-in and preserve the original summary for a wholly missing window", () => {
  const plain = { from, to: at(900), stepSeconds: 300, expected };
  const rows = [check(0, "timeout", -1), check(900, "release_mismatch")];
  const original = summarizeRelease(rows, plain);
  assert.deepEqual(original, {
    ...plain, scope: "sampled_slots_only", slots: 3, observed: 0, missing: 3,
    available: 0, unconfirmed: 0, mismatch: 0, unknownRelease: 0, verified: 0, additional: 0, outside: 2
  });
  const { intervals, ...counts } = summarizeRelease(rows, { ...plain, intervals: true });
  assert.deepEqual(counts, original);
  const whole = { from, to: plain.to, slots: 3 };
  assert.deepEqual(intervals, {
    missing: { runs: 1, longest: whole, latest: whole },
    unconfirmed: absent, mismatch: absent, unknownRelease: absent
  });
});

test("each slot contributes its worst verdict once, with the later longest run winning a tie", () => {
  const rows = [
    check(0, "timeout"), check(0, "release_mismatch", 999), check(1, "timeout"),
    check(2, "missing_release"), check(2, "release_mismatch", 1), check(3, "release_mismatch"),
    check(4), check(4, "missing_release", 999), check(5),
    check(8, "timeout"), check(8, "timeout"),
    check(10, "release_mismatch"), check(11, "release_mismatch"), check(12),
    check(13, "release_mismatch"), check(14, "missing_release"), check(15, "missing_release", 999)
  ];
  const report = summarizeRelease(rows, options(18));
  assert.deepEqual(summarizeRelease([...rows].reverse(), options(18)), report);
  assert.equal(report.additional, 4);
  assert.deepEqual(report.intervals, {
    missing: { runs: 3, longest: span(16, 18), latest: span(16, 18) },
    unconfirmed: { runs: 2, longest: span(0, 2), latest: span(8, 9) },
    mismatch: { runs: 3, longest: span(10, 12), latest: span(13, 14) },
    unknownRelease: { runs: 2, longest: span(14, 16), latest: span(14, 16) }
  });
});

test("a single verified slot has no adverse intervals, even at its last millisecond", () => {
  assert.deepEqual(summarizeRelease([check(0, "match", 999)], options(1)).intervals, {
    missing: absent, unconfirmed: absent, mismatch: absent, unknownRelease: absent
  });
});

test("a sparse window beyond 32-bit slot counts keeps both edges and the entire gap", () => {
  const last = 2 ** 32 + 1;
  const report = summarizeRelease([check(0, "timeout"), check(last, "timeout", 999)], options(last + 1));
  assert.equal(report.missing, last - 1);
  assert.deepEqual(report.intervals, {
    missing: { runs: 1, longest: span(1, last), latest: span(1, last) },
    unconfirmed: { runs: 2, longest: span(last, last + 1), latest: span(last, last + 1) },
    mismatch: absent, unknownRelease: absent
  });
});
