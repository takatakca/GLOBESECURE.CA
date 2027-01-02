import assert from "node:assert/strict";
import test from "node:test";
import { checkRelease, healthURL } from "../lib/release-health.mjs";
import { releaseSummaryCommand } from "../scripts/release-summary-input.mjs";

const expected = "c".repeat(40);
const from = "2027-01-01T12:00:00.000Z";
const to = "2027-01-01T12:05:00.000Z";
const args = ["--from", from, "--to", to, "--step-seconds", "300", "--expected-sha", expected];
const input = text => [Buffer.from(text)];

async function savedCheck(release, target = expected, instant = from) {
  const result = await checkRelease(target, {
    now: () => Date.parse(instant),
    request: async () => Response.json({ service: "globesecure-web", ok: true, timestamp: instant, release },
      { headers: { "Cache-Control": "no-store" } })
  });
  return JSON.stringify({ url: healthURL, checkedAt: instant, ...result });
}

test("two-version CLI requires complete observations on both sides and reports one exit code", async () => {
  const previous = "b".repeat(40);
  const end = "2027-01-01T12:10:00.000Z";
  const flags = [...args.map(value => value === to ? end : value),
    "--previous-sha", previous, "--transition-at", to, "--intervals"];
  const before = await savedCheck(previous, previous);
  const after = await savedCheck(expected, expected, to);
  const mismatch = await savedCheck(previous, expected, to);
  const unknown = await savedCheck("unknown", previous);
  const failed = JSON.stringify({ url: healthURL, checkedAt: from, available: false, verified: false, reason: "timeout" });
  for (const [lines, code] of [
    [[after, before], 0], [[before, mismatch], 2], [[unknown, after], 2],
    [[mismatch], 1], [[before], 1], [[failed, before, mismatch], 1]
  ]) {
    const { code: actual, report } = await releaseSummaryCommand(flags, input(lines.join("\r\n")));
    assert.equal(actual, code);
    assert.equal(report.transitionAt, to);
    assert.equal(report.before.expected, previous);
    assert.equal(report.after.expected, expected);
    assert.equal(report.before.intervals.missing.runs, lines.length === 1 && lines[0] === mismatch ? 1 : 0);
    assert.equal(report.after.intervals.mismatch.runs, lines.includes(mismatch) ? 1 : 0);
  }
  const wrongSide = await savedCheck(previous, previous, to);
  const invalid = await releaseSummaryCommand(flags, input([before, after, wrongSide].join("\n")));
  assert.equal(invalid.code, 65);
  assert.equal(invalid.report, undefined);
  assert.ok(!invalid.error.includes(previous));
});

test("invalid transition arguments never consume saved observations", async () => {
  let reads = 0;
  const untouched = { *[Symbol.iterator]() { reads++; } };
  const base = args.map(value => value === "300" ? "60" : value);
  const old = ["--previous-sha", "a".repeat(40)];
  const boundary = ["--transition-at", "2027-01-01T12:02:00.000Z"];
  for (const extra of [old, boundary, [...old, ...boundary, ...old], [...old, ...boundary, ...boundary],
    [...old, "--transition-at", from], [...old, "--transition-at", "2027-01-01T12:02:00.001Z"],
    ["--previous-sha", expected, ...boundary]]) {
    const result = await releaseSummaryCommand([...base, ...extra], untouched);
    assert.equal(result.code, 64);
    assert.equal(result.report, undefined);
  }
  assert.equal(reads, 0);
});

test("rollback CLI restores the previous expectation and combines all three exit statuses", async () => {
  const previous = "b".repeat(40);
  const rollbackAt = "2027-01-01T12:10:00.000Z";
  const end = "2027-01-01T12:15:00.000Z";
  const flags = [...args.map(value => value === to ? end : value),
    "--previous-sha", previous, "--transition-at", to, "--rollback-at", rollbackAt];
  const before = await savedCheck(previous, previous);
  const after = await savedCheck(expected, expected, to);
  const restored = await savedCheck(previous, previous, rollbackAt);
  const mismatch = await savedCheck(expected, previous, rollbackAt);
  const failed = JSON.stringify({
    url: healthURL, checkedAt: rollbackAt, available: false, verified: false, reason: "timeout"
  });
  for (const [lines, code] of [
    [[restored, before, after], 0],
    [[before, after, mismatch], 2],
    [[before, await savedCheck(previous, expected, to), restored], 2],
    [[await savedCheck("unknown", previous), after, restored], 2],
    [[before, after], 1], [[before, mismatch], 1], [[before, after, failed, restored], 1]
  ]) {
    const result = await releaseSummaryCommand([...flags, "--intervals"], input(lines.join("\n")));
    assert.equal(result.code, code);
    const { report } = result;
    assert.deepEqual(Object.keys(report).sort(), ["after", "before", "rollback", "rollbackAt", "scope", "transitionAt"]);
    assert.equal(report.scope, "sampled_slots_only");
    assert.equal(report.transitionAt, to);
    assert.equal(report.rollbackAt, rollbackAt);
    assert.deepEqual([report.before, report.after, report.rollback].map(p => [p.from, p.to, p.expected]), [
      [from, to, previous], [to, rollbackAt, expected], [rollbackAt, end, previous]
    ]);
    assert.equal(report.rollback.intervals.mismatch.runs, lines.includes(mismatch) ? 1 : 0);
    assert.equal(report.rollback.unconfirmed, lines.includes(failed) ? 1 : 0);
  }

  const wrongTarget = await savedCheck(expected, expected, rollbackAt);
  const invalid = await releaseSummaryCommand(flags, input([before, after, restored, wrongTarget].join("\n")));
  assert.equal(invalid.code, 65);
  assert.equal(invalid.report, undefined);
  assert.ok(!invalid.error.includes(expected) && !invalid.error.includes(previous));
});

test("rollback requires a complete transition and a later internal slot before reading input", async () => {
  const base = args.map(value => value === "300" ? "60" : value);
  const old = ["--previous-sha", "a".repeat(40)];
  const boundary = ["--transition-at", "2027-01-01T12:02:00.000Z"];
  const pair = [...old, ...boundary];
  const rollback = ["--rollback-at", "2027-01-01T12:04:00.000Z"];
  let reads = 0;
  const untouched = { *[Symbol.iterator]() { reads++; } };
  for (const extra of [
    rollback, [...old, ...rollback], [...boundary, ...rollback], [...pair, ...rollback, ...rollback],
    [...pair, "--rollback-at"], [...pair, "--rollback-at", "2027-01-01T12:03:00.001Z"],
    [...pair, "--rollback-at", "2027-01-01T12:03:00Z"], [...pair, "--rollback-at", boundary[1]],
    [...pair, "--rollback-at", "2027-01-01T12:01:00.000Z"], [...pair, "--rollback-at", to],
    [...pair, "--rollback-at", "2027-01-01T12:06:00.000Z"]
  ]) {
    const result = await releaseSummaryCommand([...base, ...extra], untouched);
    assert.equal(result.code, 64);
    assert.equal(result.report, undefined);
  }
  assert.equal(reads, 0);
});

test("saved checker output can be summarized across arbitrary input chunk boundaries", async () => {
  const line = await savedCheck(expected);
  const bytes = Buffer.from(line + "\r\n\n" + line);
  const { code, report } = await releaseSummaryCommand(args, [bytes.subarray(0, 9), bytes.subarray(9)]);
  assert.equal(code, 0);
  assert.equal(report.scope, "sampled_slots_only");
  assert.equal(report.verified, 1);
  assert.equal(report.additional, 1);
  assert.equal(report.missing, 0);
  assert.equal(report.expected, expected);
  assert.equal(Object.hasOwn(report, "uptime"), false);
});

test("one ambiguous observation invalidates the whole file even when the final value looks valid", async () => {
  const good = await savedCheck(expected);
  const marker = "synthetic-private-value";
  for (const field of [
    '"url":"private"', '"available":false', '"verified":false', '"ver\\u0069fied":true',
    '"reason":"timeout"', '"checkedAt":"' + to + '"', '"status":503',
    '"release":"' + marker + '"', '"\\u0065xpected":"' + "d".repeat(40) + '"'
  ]) {
    const bad = "{ " + field + ", " + good.slice(1);
    const bytes = Buffer.from(good + "\r\n" + bad + "\n" + good);
    const cut = Buffer.byteLength(good) + 6;
    for (const flags of [args, [...args, "--intervals"]]) {
      const result = await releaseSummaryCommand(flags, [bytes.subarray(0, cut), bytes.subarray(cut)]);
      assert.equal(result.code, 65, field);
      assert.equal(result.report, undefined);
      assert.ok(!result.error.includes(marker));
    }
  }
});

test("a single escaped name is valid and a rejected probe remains an unconfirmed observation", async () => {
  const line = (await savedCheck(expected)).replace('"release"', '"rele\\u0061se"');
  assert.equal((await releaseSummaryCommand(args, input(line))).code, 0);
  const body = '{"ok":false,"ok":true,"service":"globesecure-web","release":"' + expected + '","timestamp":"' + from + '"}';
  const result = await checkRelease(expected, {
    now: () => Date.parse(from),
    request: async () => new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } })
  });
  assert.equal(result.reason, "invalid_health");
  const saved = JSON.stringify({ url: healthURL, checkedAt: from, ...result });
  const summary = await releaseSummaryCommand(args, input(line + "\n" + saved));
  assert.equal(summary.code, 1);
  assert.equal(summary.report.unconfirmed, 1);
  assert.equal(summary.report.verified, 0);
  assert.equal(summary.report.additional, 1);
});

test("missing observations, unconfirmed health and unknown or different versions stay distinct", async () => {
  const empty = await releaseSummaryCommand(args, []);
  assert.equal(empty.code, 1);
  assert.equal(empty.report.missing, 1);
  const failed = JSON.stringify({ url: healthURL, checkedAt: from, available: false, verified: false, reason: "timeout" });
  const unconfirmed = await releaseSummaryCommand(args, input(failed));
  assert.equal(unconfirmed.code, 1);
  assert.equal(unconfirmed.report.unconfirmed, 1);
  for (const [release, key] of [["local", "unknownRelease"], ["d".repeat(40), "mismatch"]]) {
    const result = await releaseSummaryCommand(args, input(await savedCheck(release)));
    assert.equal(result.code, 2);
    assert.equal(result.report.available, 1);
    assert.equal(result.report[key], 1);
  }
});

test("the offline summary treats a timed-out observation as unconfirmed even beside a later match", async () => {
  let expire;
  const pending = Promise.withResolvers();
  const clock = { setTimeout(callback) { expire = callback; return 1; }, clearTimeout() {} };
  const check = checkRelease(expected, { request: () => pending.promise, clock, now: () => Date.parse(from) });
  expire();
  const timeout = await check;
  assert.equal(timeout.reason, "timeout");
  pending.reject(new Error("synthetic late rejection"));
  const failed = JSON.stringify({ url: healthURL, checkedAt: from, ...timeout });
  const match = JSON.parse(await savedCheck(expected));
  match.checkedAt = "2027-01-01T12:00:09.000Z";
  const result = await releaseSummaryCommand(args, input(failed + "\n" + JSON.stringify(match)));
  assert.equal(result.code, 1);
  assert.equal(result.report.unconfirmed, 1);
  assert.equal(result.report.missing, 0);
  assert.equal(result.report.additional, 1);
  assert.equal(result.report.verified, 0);
});

test("the saved freshness instant stays inside the last slot at the exact skew limit", async () => {
  const instant = Date.parse(to) - 1;
  const timestamp = new Date(instant - 90_000).toISOString();
  for (const [release, code] of [[expected, 0], ["local", 2], ["d".repeat(40), 2]]) {
    let reads = 0;
    const result = await checkRelease(expected, {
      now: () => instant + reads++,
      request: async () => Response.json({ service: "globesecure-web", ok: true, timestamp, release },
        { headers: { "Cache-Control": "no-store" } })
    });
    assert.equal(result.checkedAt, new Date(instant).toISOString());
    assert.equal(reads, 1);
    const line = JSON.stringify({ url: healthURL, ...result });
    const plain = await releaseSummaryCommand(args, input(line));
    const detailed = await releaseSummaryCommand(["--intervals", ...args], input(line));
    assert.equal(plain.code, code);
    assert.equal(detailed.code, code);
    const { intervals, ...base } = detailed.report;
    assert.deepEqual(base, plain.report);
    assert.equal(base.observed, 1);
    assert.equal(base.outside, 0);
    assert.equal(intervals.missing.runs, 0);
    if (code === 2) {
      const key = release === "local" ? "unknownRelease" : "mismatch";
      assert.deepEqual(intervals[key].latest, { from, to, slots: 1 });
    }
  }
});

test("intervals are opt-in, retain missing-data status and never expose a partial report", async () => {
  const flags = [...args, "--intervals"];
  const empty = await releaseSummaryCommand(flags, []);
  assert.equal(empty.code, 1);
  assert.deepEqual(empty.report.intervals.missing.longest, { from, to, slots: 1 });
  const bad = await releaseSummaryCommand(flags, input(await savedCheck(expected) + "\nprivate-value"));
  assert.equal(bad.code, 65);
  assert.equal(bad.report, undefined);
  assert.doesNotMatch(bad.error, /private-value/);
});

test("bad command arguments fail before reading and malformed input never generates a partial report", async () => {
  const marker = "synthetic-private-value";
  const untouched = { [Symbol.iterator]() { assert.fail("must not read"); } };
  for (const bad of [[], [...args, marker], [...args, "--from", from], args.slice(0, -2),
    [...args, "--intervals", "--intervals"], [...args, "--intervals=false"],
    args.map(arg => arg === "300" ? "3e2" : arg)]) {
    const result = await releaseSummaryCommand(bad, untouched);
    assert.equal(result.code, 64);
    assert.doesNotMatch(result.error, /synthetic-private-value/);
  }
  const line = await savedCheck(expected);
  for (const chunk of [Buffer.from("{" + marker), Buffer.from(" ".repeat(2049)), Buffer.from([0xff]),
    Buffer.from(JSON.stringify({ ...JSON.parse(line), notes: marker }))]) {
    const result = await releaseSummaryCommand(args, [Buffer.from(line + "\n"), chunk]);
    assert.equal(result.code, 65);
    assert.equal(result.report, undefined);
    assert.doesNotMatch(result.error, /synthetic-private-value/);
  }
});
