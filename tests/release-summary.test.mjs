import test from "node:test";
import assert from "node:assert/strict";
import { summarizeRelease } from "../lib/release-summary.mjs";

const expected = "a".repeat(40);
const other = "b".repeat(40);
const url = "https://globesecure.ca/api/health";
const from = "2026-07-01T12:00:00.000Z";
const at = ms => new Date(Date.parse(from) + ms).toISOString();
const options = { from, to: at(1_200_000), stepSeconds: 300, expected };

function check(ms, reason = "match") {
  const checkedAt = at(ms);
  const row = { url, checkedAt, available: false, verified: false, reason };
  if (reason === "request_failed") return row;
  if (reason === "http_status") return { ...row, status: 503 };
  const success = { ...row, available: true, status: 200, expected, timestamp: checkedAt };
  if (reason === "missing_release") return success;
  return { ...success, release: reason === "match" ? expected : other, verified: reason === "match" };
}

function assertCounts(rows, counts) {
  const summary = summarizeRelease(rows, options);
  for (const [key, value] of Object.entries(counts)) assert.equal(summary[key], value, key);
}

test("empty slots stay missing and valid checks outside the half-open window count separately", () => {
  const empty = { slots: 4, observed: 0, missing: 4, available: 0, unconfirmed: 0,
    verified: 0, mismatch: 0, unknownRelease: 0, additional: 0, outside: 0 };
  assertCounts([], empty);
  const outside = [check(-1), check(1_200_000, "request_failed")];
  assertCounts(outside, { ...empty, outside: 2 });
  assertCounts([...outside, check(0), check(299_999), check(300_000, "http_status"), check(1_199_999)], {
    slots: 4, observed: 3, missing: 1, available: 2, unconfirmed: 1,
    verified: 2, mismatch: 0, unknownRelease: 0, additional: 1, outside: 2
  });
});

test("the most conservative result wins each slot regardless of order or duplicate checks", () => {
  const rows = [
    check(0, "request_failed"), check(1, "release_mismatch"), check(2, "missing_release"), check(3),
    check(300_000, "release_mismatch"), check(300_001, "missing_release"), check(300_002),
    check(600_000, "missing_release"), check(600_001), check(900_000), check(900_000)
  ];
  const counts = { slots: 4, observed: 4, missing: 0, available: 3, unconfirmed: 1,
    verified: 1, mismatch: 1, unknownRelease: 1, additional: 7, outside: 0 };
  assertCounts(rows, counts);
  assertCounts([...rows].reverse(), counts);
});

test("freshness is checked against the observation, which determines the slot", () => {
  const rows = [{ ...check(0), timestamp: at(-90_000) }, { ...check(1_199_999), timestamp: at(1_289_999) }];
  assertCounts(rows, { observed: 2, verified: 2, outside: 0, missing: 2 });
  for (const skew of [-90_001, 90_001]) {
    for (const reason of ["match", "release_mismatch", "missing_release"]) {
      assert.throws(() => summarizeRelease([{ ...check(0, reason), timestamp: at(skew) }], options));
    }
  }
});

test("transport and health failures are observed but cannot establish availability", () => {
  const failure = check(0, "request_failed");
  for (const change of [
    { reason: "timeout" }, { reason: "timeout", status: 200 }, { reason: "redirect", status: 302 },
    ...["content_type", "invalid_health", "cache_unverified", "time_unverified"].map(reason => ({ reason, status: 200 }))
  ]) {
    assertCounts([{ ...failure, ...change }], { observed: 1, missing: 3, unconfirmed: 1, available: 0, verified: 0 });
  }
});

test("require real canonical UTC endpoints, whole slots and a valid expected release", () => {
  for (const change of [
    { from: "2026-07-01T12:00:00Z" }, { to: "2026-07-01T12:20:00.000+00:00" },
    { to: from }, { to: at(-300_000) }, { to: at(1_200_001) },
    { stepSeconds: 0 }, { stepSeconds: -300 }, { stepSeconds: 1.5 }, { stepSeconds: "300" },
    { expected: undefined }, { expected: expected.toUpperCase() }, { expected: "0".repeat(40) }
  ]) assert.throws(() => summarizeRelease([], { ...options, ...change }));
});

test("reject inconsistent observations even outside the window without echoing private values", () => {
  const marker = "private-test-value";
  const match = check(0);
  const invalid = [
    null, [], {}, { ...match, url: url + "?" + marker }, { ...match, reason: marker }, { ...match, details: marker },
    { ...match, checkedAt: from.replace(".000Z", "Z") },
    { ...match, checkedAt: "2026-02-29T12:00:00.000Z" },
    { ...match, timestamp: from.replace("Z", "+00:00") },
    { ...match, timestamp: undefined }, { ...match, status: 503 }, { ...match, available: false },
    { ...match, verified: "true" }, { ...match, release: other }, { ...match, release: marker },
    { ...match, expected: other, release: other }, { ...check(-1), expected: other, release: other },
    { ...check(0, "release_mismatch"), release: expected },
    { ...check(0, "missing_release"), verified: true }, { ...check(0, "missing_release"), release: expected },
    { ...check(0, "http_status"), verified: true }, { ...check(0, "http_status"), status: 200 },
    { ...check(0, "request_failed"), reason: marker }, { ...check(0, "request_failed"), release: expected }
  ];
  for (const row of invalid) {
    assert.throws(() => summarizeRelease([match, row], options), error => {
      assert.doesNotMatch(String(error), /private-test-value/);
      return true;
    });
  }
});
