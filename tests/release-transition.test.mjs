import test from "node:test";
import assert from "node:assert/strict";
import { summarizeRelease } from "../lib/release-summary.mjs";

const previous = "a".repeat(40);
const expected = "b".repeat(40);
const transitionAt = "2028-03-01T00:00:00.123Z";
const at = (slot, ms = 0) => new Date(Date.parse(transitionAt) + slot * 60_000 + ms).toISOString();
const base = { from: at(-3), to: at(4), stepSeconds: 60, expected };
const options = { ...base, previous, transitionAt };
const scope = "sampled_slots_only";
const url = "https://globesecure.ca/api/health";

function check(checkedAt, target, release = target) {
  const row = { url, checkedAt, timestamp: checkedAt, available: true, status: 200, expected: target };
  if (release === null) return { ...row, verified: false, reason: "missing_release" };
  const verified = release === target;
  return { ...row, verified, release, reason: verified ? "match" : "release_mismatch" };
}
const timeout = checkedAt => ({ url, checkedAt, available: false, verified: false, reason: "timeout" });

test("without a transition the original flat summary stays intact", () => {
  assert.deepEqual(summarizeRelease([check(at(-1), expected)], base), {
    scope, ...base, slots: 7, observed: 1, missing: 6, available: 1, verified: 1,
    mismatch: 0, unknownRelease: 0, unconfirmed: 0, additional: 0, outside: 0
  });
});

test("checkedAt selects the release even when the server timestamp crosses the boundary", () => {
  const rows = [
    check(at(-3, -1), previous),
    check(base.from, previous), check(at(-2), previous), timeout(at(-2)),
    check(at(0, -2), previous), { ...check(at(0, -1), previous, expected), timestamp: at(1, -1) },
    { ...check(transitionAt, expected), timestamp: at(-1) },
    check(at(1), expected, null), check(at(1), expected), check(at(1), expected),
    timeout(at(4, -1)), check(base.to, expected), timeout(at(5))
  ];
  const wanted = {
    scope, transitionAt,
    before: {
      scope, from: base.from, to: transitionAt, stepSeconds: 60, expected: previous,
      slots: 3, observed: 3, missing: 0, available: 2, verified: 1,
      mismatch: 1, unknownRelease: 0, unconfirmed: 1, additional: 2, outside: 1
    },
    after: {
      scope, from: transitionAt, to: base.to, stepSeconds: 60, expected,
      slots: 4, observed: 3, missing: 1, available: 2, verified: 1,
      mismatch: 0, unknownRelease: 1, unconfirmed: 1, additional: 2, outside: 2
    }
  };
  function* observations() { yield* rows; }
  assert.deepEqual(summarizeRelease(observations(), options), wanted);
  assert.deepEqual(summarizeRelease([...rows].reverse(), options), wanted);
});

test("gaps and failures spanning the transition give each release its own half-open intervals", () => {
  const slice = (first, end) => ({ from: at(first), to: at(end), slots: end - first });
  const interval = span => ({ runs: 1, longest: span, latest: span });
  for (const outcome of ["missing", "unconfirmed"]) {
    const rows = [check(base.from, previous), check(at(3), expected)];
    if (outcome === "unconfirmed") {
      for (let i = -2; i < 3; i++) rows.push(timeout(at(i)));
    }
    const { before, after } = summarizeRelease(rows, { ...options, intervals: true });
    assert.deepEqual(before.intervals[outcome], interval(slice(-2, 0)));
    assert.deepEqual(after.intervals[outcome], interval(slice(0, 3)));
  }
});

test("wrong expected releases invalidate observations on either side, including outside the window", () => {
  for (const [time, wrong] of [[at(-4), expected], [at(0, -1), expected], [transitionAt, previous], [base.to, previous]]) {
    for (const release of [wrong, null, "c".repeat(40)]) {
      assert.throws(() => summarizeRelease([check(time, wrong, release)], options));
    }
  }
  for (const time of [at(-1), transitionAt]) {
    assert.throws(() => summarizeRelease([{ ...timeout(time), expected: time === transitionAt ? expected : previous }], options));
    assert.throws(() => summarizeRelease([{ ...check(time, time === transitionAt ? expected : previous),
      timestamp: new Date(Date.parse(time) + 90_001).toISOString() }], options));
  }
});

test("a transition requires distinct commits and an exact internal boundary relative to the window", () => {
  for (const invalid of [
    { ...base, previous }, { ...base, transitionAt }, { ...options, previous: expected },
    { ...options, previous: "0".repeat(40) }, { ...options, previous: previous.toUpperCase() },
    { ...options, expected: "bad" }, { ...options, stepSeconds: 120 }
  ]) assert.throws(() => summarizeRelease([], invalid));
  for (const instant of [base.from, base.to, at(-4), at(5), at(0, 1), at(0, -123), null,
    "2028-03-01T00:00:00.123+00:00", "2028-02-30T00:00:00.123Z", "2028-03-01T00:00:00Z"]) {
    assert.throws(() => summarizeRelease([], { ...options, transitionAt: instant }));
  }
});

test("declared rollback separates identical versions and uses the check instant at both edges", () => {
  const rollbackAt = at(2);
  const config = { ...options, rollbackAt, intervals: true };
  const first = [check(at(-4), previous), check(at(-3), previous), check(at(-2), previous), check(at(-1), previous)];
  const second = [check(at(0), expected), { ...check(at(2, -1), expected), timestamp: at(2) }];
  const third = [
    { ...check(rollbackAt, previous, expected), timestamp: at(1) },
    check(rollbackAt, previous), check(at(3), previous, null), check(base.to, previous)
  ];
  const rows = [...third, ...first, ...second];
  const result = summarizeRelease(rows.values(), config);
  assert.deepEqual(result, summarizeRelease(rows.reverse(), config));
  const single = (slice, from, to, expected) =>
    summarizeRelease(slice, { from, to, expected, stepSeconds: 60, intervals: true });
  assert.deepEqual(result, {
    scope, transitionAt, rollbackAt,
    before: single(first, base.from, transitionAt, previous),
    after: single(second, transitionAt, rollbackAt, expected),
    rollback: single(third, rollbackAt, base.to, previous)
  });
  assert.equal(result.before.verified, 3);
  assert.equal(result.after.verified, 2);
  assert.equal(result.rollback.verified, 0);
  assert.equal(result.rollback.mismatch, 1);
  assert.equal(result.rollback.additional, 1);
  assert.equal(result.rollback.unknownRelease, 1);
  assert.equal(result.rollback.outside, 1);
});

test("a return has no observed evidence until its own samples arrive", () => {
  const rollbackAt = at(2);
  const config = { ...options, rollbackAt, intervals: true };
  const { after, rollback } = summarizeRelease([check(at(-1), previous), check(at(0), expected)], config);
  assert.deepEqual(after.intervals.missing.longest, { from: at(1), to: rollbackAt, slots: 1 });
  assert.deepEqual(rollback.intervals.missing.longest, { from: rollbackAt, to: base.to, slots: 2 });
  assert.equal(rollback.observed, 0);
  for (const [instant, target] of [[at(2, -1), previous], [rollbackAt, expected], [base.to, expected]]) {
    assert.throws(() => summarizeRelease([check(instant, target)], config));
  }
});

test("the optional return requires a transition, a later aligned instant and a nonempty final period", () => {
  for (const rollbackAt of [null, "", at(-1), at(0), at(1, 1), base.to, at(5), "2028-02-31T00:01:00.123Z"]) {
    assert.throws(() => summarizeRelease([], { ...options, rollbackAt }), RangeError);
  }
  for (const partial of [base, { ...base, previous }, { ...base, transitionAt }]) {
    assert.throws(() => summarizeRelease([], { ...partial, rollbackAt: at(1) }), RangeError);
  }
  const final = summarizeRelease([timeout(at(3))], { ...options, rollbackAt: at(3) });
  assert.equal(final.rollback.slots, 1);
  assert.equal(final.rollback.unconfirmed, 1);
});
