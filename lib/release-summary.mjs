import { healthURL, maxSkewMs, validReleaseSha } from "./release-health.mjs";

function instant(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : NaN;
}

export function releaseWindow({ from, to, stepSeconds, expected }) {
  const start = instant(from);
  const end = instant(to);
  if (!validReleaseSha(expected) || !Number.isSafeInteger(stepSeconds) || stepSeconds < 1 ||
      !Number.isFinite(start) || !Number.isFinite(end) || start >= end ||
      (end - start) % (stepSeconds * 1000) !== 0) {
    throw new RangeError("Invalid release summary window or expected commit");
  }
  return { start, end, step: stepSeconds * 1000 };
}

// These are the failure records emitted by check-release. An inability
// to confirm availability is not necessarily a service outage.
function validFailure({ reason, status, expected, timestamp, release, verified }) {
  if (verified !== false || expected !== undefined || timestamp !== undefined || release !== undefined) return false;
  if (reason === "request_failed") return status === undefined;
  if (reason === "timeout") return status === undefined || status === 200;
  if (!Number.isInteger(status) || status < 100 || status > 599) return false;
  if (reason === "redirect") return true;
  if (reason === "http_status") return status !== 200 && (status < 300 || status >= 400);
  return status === 200 && ["content_type", "invalid_health", "cache_unverified", "time_unverified"].includes(reason);
}

const keys = new Set(["url", "checkedAt", "available", "verified", "reason", "status", "expected", "timestamp", "release"]);
const outcomes = ["verified", "unknownRelease", "mismatch", "unconfirmed"];

function verdict(row, checked, expected) {
  if (!Number.isFinite(checked) || row.url !== healthURL || Object.keys(row).some(key => !keys.has(key))) return null;
  if (row.available === false && validFailure(row)) return "unconfirmed";
  if (row.available !== true || row.status !== 200 || row.expected !== expected) return null;
  const stamp = instant(row.timestamp);
  if (!Number.isFinite(stamp) || Math.abs(checked - stamp) > maxSkewMs) return null;
  if (row.reason === "missing_release" && row.verified === false && row.release === undefined) return "unknownRelease";
  if (!validReleaseSha(row.release)) return null;
  if (row.reason === "match" && row.verified === true && row.release === expected) return "verified";
  if (row.reason === "release_mismatch" && row.verified === false && row.release !== expected) return "mismatch";
  return null;
}

// A run describes adjacent sample slots, never a measured outage duration.
// Walk only observed indices. Even a multi-year gap takes one update.
function summarizeIntervals(seen, slots, start, step) {
  const intervals = Object.fromEntries(["missing", "unconfirmed", "mismatch", "unknownRelease"]
    .map(kind => [kind, { runs: 0, longest: null, latest: null }]));
  function record(kind, first, end) {
    const bucket = intervals[kind];
    bucket.runs++;
    bucket.latest = { first, slots: end - first };
    if (!bucket.longest || bucket.latest.slots >= bucket.longest.slots) bucket.longest = bucket.latest;
  }

  const indices = [...seen.keys()].sort((a, b) => a - b);
  let cursor = 0;
  let i = 0;
  while (i < indices.length) {
    const first = indices[i++];
    if (cursor < first) record("missing", cursor, first);
    const rank = seen.get(first);
    cursor = first + 1;
    while (indices[i] === cursor && seen.get(cursor) === rank) {
      cursor++;
      i++;
    }
    if (outcomes[rank] !== "verified") record(outcomes[rank], first, cursor);
  }
  if (cursor < slots) record("missing", cursor, slots);

  const iso = index => new Date(start + index * step).toISOString();
  for (const bucket of Object.values(intervals)) {
    for (const key of ["longest", "latest"]) {
      const run = bucket[key];
      if (run) bucket[key] = { from: iso(run.first), to: iso(run.first + run.slots), slots: run.slots };
    }
  }
  return intervals;
}

// Use the checker's own clock for slot assignment, never the server's clock.
// Keep the least favorable observation in each slot, independent of input order.
export function summarizeRelease(rows, options) {
  if (typeof rows === "string" || typeof rows?.[Symbol.iterator] !== "function") {
    throw new TypeError("Expected parsed release observations");
  }
  const { start, end, step } = releaseWindow(options);
  const { from, to, stepSeconds, expected } = options;
  const slots = (end - start) / step;
  const seen = new Map();
  let outside = 0;
  let additional = 0;
  for (const row of rows) {
    const checked = instant(row?.checkedAt);
    const kind = verdict(row, checked, expected);
    if (!kind) throw new Error("Invalid release observation");
    if (checked < start || checked >= end) {
      outside++;
      continue;
    }
    const index = Math.floor((checked - start) / step);
    const rank = outcomes.indexOf(kind);
    if (seen.has(index)) additional++;
    seen.set(index, Math.max(rank, seen.get(index) ?? -1));
  }
  const counts = { unconfirmed: 0, mismatch: 0, unknownRelease: 0, verified: 0 };
  for (const rank of seen.values()) counts[outcomes[rank]]++;
  return {
    scope: "sampled_slots_only", from, to, stepSeconds, expected,
    slots, observed: seen.size, missing: slots - seen.size,
    available: seen.size - counts.unconfirmed, ...counts, additional, outside,
    ...(options.intervals === true ? { intervals: summarizeIntervals(seen, slots, start, step) } : {})
  };
}
