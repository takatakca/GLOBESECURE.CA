import { nextReviewVersion, parseApproval, validShiftId } from "./approval.mjs";
import { consistentShiftHours, timesheetEntries, timesheetPeriod } from "./timesheets.mjs";

export const reviewLimit = 2000;
const pageSize = 50;
const day = 86400_000;
const statuses = ["unreviewed", "approved", "revoked"];
export const supervisorFields = Object.freeze([
  "id", "agent_sub", "started_at", "stopped_at", "hours", "review_status", "review_version"
]);

function exact(value, fields) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

function supervisorEntries(payload, period, validRow) {
  if (!exact(payload, ["period", "entries", "limit"]) || payload.limit !== reviewLimit ||
      !exact(payload.period, ["start", "end"])) return null;
  const entries = timesheetEntries(payload, period, reviewLimit);
  if (!entries) return null;
  let previous = Infinity;
  for (const row of entries) {
    if (!validRow(row) || Date.parse(row.started_at) > previous) return null;
    previous = Date.parse(row.started_at);
  }
  return entries;
}

export function reviewEntries(payload, period) {
  return supervisorEntries(payload, period, reviewDecision);
}

// The direct CSV query skips the event count. Its NULL placeholder is
// never an actionable review version and must stay out of the export.
export function directCsvEntries(payload, period) {
  return supervisorEntries(payload, period, row => supervisorShift(row) && row.review_version === null);
}

// A session subject is opaque. Keep exact values, including case, and use
// only the identities in the already authorized supervisor report.
export function scopeSupervisorEntries(entries, agent = "") {
  if (!Array.isArray(entries) || entries.length > reviewLimit ||
      typeof agent !== "string" || (agent !== "" && !agent.trim())) return null;
  const subjects = new Set();
  for (const row of entries) {
    if (typeof row?.agent_sub !== "string" || !row.agent_sub.trim()) return null;
    subjects.add(row.agent_sub);
  }
  return {
    agents: [...subjects].sort(),
    entries: agent === "" ? entries : entries.filter(row => row.agent_sub === agent),
    missing: agent !== "" && !subjects.has(agent)
  };
}

// The report already contains canonical UTC instants. Touching endpoints
// and zero-length shifts do not have any time in common.
export function sharedShiftTime(a, b) {
  if (a.agent_sub !== b.agent_sub || a.id === b.id) return null;
  const start = Math.max(Date.parse(a.started_at), Date.parse(b.started_at));
  const stop = Math.min(Date.parse(a.stopped_at), Date.parse(b.stopped_at));
  return start < stop ? { start, stop } : null;
}

// Scan the complete authorized scope, before status filtering or paging.
// Keep only the furthest end seen per agent and one example per shift.
// Nested intervals must not hide later overlaps with the longer shift.
export function overlappingShifts(entries) {
  const ordered = [...entries].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  const furthest = new Map();
  const examples = new Map();
  for (const row of ordered) {
    if (Date.parse(row.stopped_at) <= Date.parse(row.started_at)) continue;
    const previous = furthest.get(row.agent_sub);
    if (previous && sharedShiftTime(previous, row)) {
      if (!examples.has(previous.id)) examples.set(previous.id, row);
      examples.set(row.id, previous);
    }
    if (!previous || Date.parse(previous.stopped_at) < Date.parse(row.stopped_at)) {
      furthest.set(row.agent_sub, row);
    }
  }
  return examples;
}

// Keep the total hours and the evidence for each overlap independent of
// the current table filter. Only rows will be paged or offered for review.
export function supervisorShiftView(entries, agent = "", overlapsOnly = false) {
  if (typeof overlapsOnly !== "boolean") return null;
  const scope = scopeSupervisorEntries(entries, agent);
  if (!scope) return null;
  const overlaps = overlappingShifts(scope.entries);
  const rows = overlapsOnly ? scope.entries.filter(row => overlaps.has(row.id)) : scope.entries;
  return { ...scope, overlaps, rows };
}

// Called with a complete, validated period before status filtering or paging.
// Add the hundredths shown on each shift to reconcile with the table and CSV.
// No identifiers are returned with the totals.
export function timesheetTotals(entries) {
  if (!Array.isArray(entries) || entries.length > reviewLimit) return null;
  const totals = { all: 0, approved: 0, revoked: 0, unreviewed: 0 };
  const seen = new Set();
  for (const row of entries) {
    if (typeof row?.id !== "string" || !row.id.trim() || seen.has(row.id) ||
        !statuses.includes(row.review_status) || !Number.isFinite(row.hours) || row.hours < 0) return null;
    const units = Math.round(row.hours * 100);
    if (units / 100 !== row.hours || !Number.isSafeInteger(totals.all + units)) return null;
    seen.add(row.id);
    totals.all += units;
    totals[row.review_status] += units;
  }
  return totals;
}

// Always split at midnight UTC. Each smaller period still goes through
// the existing server limits, and neither is requested automatically.
export function splitReviewPeriod(period, now = Date.now()) {
  if (typeof period?.startDay !== "string" || !period.startDay ||
      typeof period.endDay !== "string" || !period.endDay) return [];
  const range = timesheetPeriod(period.startDay, period.endDay, now);
  if (!range || range.start !== period.start || range.until !== period.until) return [];
  const first = Date.parse(range.start);
  const days = (Date.parse(range.until) - first) / day;
  if (days < 2) return [];
  const boundary = first + Math.floor(days / 2) * day;
  const date = time => new Date(time).toISOString().slice(0, 10);
  return [
    timesheetPeriod(range.startDay, date(boundary - day), now),
    timesheetPeriod(date(boundary), range.endDay, now)
  ];
}

function filteredShifts(entries, filter) {
  if (!Array.isArray(entries) || entries.length > reviewLimit ||
      (filter !== "all" && !statuses.includes(filter))) return null;
  const counts = { all: entries.length, unreviewed: 0, approved: 0, revoked: 0 };
  const matching = [];
  for (const row of entries) {
    if (!statuses.includes(row?.review_status)) return null;
    counts[row.review_status]++;
    if (filter === "all" || row.review_status === filter) matching.push(row);
  }
  return { matching, counts };
}

// Use the same authorized rows as the table, before pagination. A shift
// crossing midnight belongs in full to its UTC start date, as in the API.
export function dailyTimesheetTotals(entries, filter = "all") {
  const totals = timesheetTotals(entries);
  const selection = totals && filteredShifts(entries, filter);
  if (!selection) return null;

  let first = Infinity, last = -Infinity;
  for (const row of entries) {
    const start = row.started_at;
    if (typeof start !== "string" || !/^(?!0000-)\d{4}-/.test(start)) return null;
    const instant = Date.parse(start);
    if (!Number.isFinite(instant) || new Date(instant).toISOString() !== start) return null;
    const date = Math.floor(instant / day);
    first = Math.min(first, date);
    last = Math.max(last, date);
    if (last - first > 92) return null;
  }
  const byDay = new Map();
  for (const row of selection.matching) {
    const key = row.started_at.slice(0, 10);
    const group = byDay.get(key) ?? { day: key, count: 0, units: 0 };
    group.count++;
    group.units += Math.round(row.hours * 100);
    byDay.set(key, group);
  }
  const days = [...byDay.keys()].sort().reverse().map(key => byDay.get(key));
  return { count: selection.matching.length, units: totals[filter], days };
}

// Search only the same already authorized subset used for paging. Do
// not distinguish a filtered-out reference from an unknown one.
export function findShiftPage(entries, filter, reference) {
  const term = typeof reference === "string" ? reference.trim().toLowerCase() : "";
  if (!validShiftId(term)) return { kind: "invalid" };
  const selection = filteredShifts(entries, filter);
  if (!selection) return { kind: "unavailable" };
  const { matching } = selection;
  const position = matching.findIndex(row => row.id === term);
  if (position < 0) return { kind: "missing" };
  if (matching.some((row, i) => i !== position && row.id === term)) return { kind: "unavailable" };
  return { kind: "found", page: Math.floor(position / pageSize) + 1, index: position % pageSize, row: matching[position] };
}

// Page only a complete, validated report. Keep the original row objects
// so a decision can be checked against the currently displayed page.
export function reviewPage(entries, filter = "all", requested = 1) {
  if (!Number.isSafeInteger(requested) || requested < 1) return null;
  const selection = filteredShifts(entries, filter);
  if (!selection) return null;
  const { matching, counts } = selection;
  const total = matching.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requested, pages);
  const offset = (page - 1) * pageSize;
  return { entries: matching.slice(offset, offset + pageSize), counts, page, pages, total };
}

function supervisorShift(row) {
  return exact(row, supervisorFields) && statuses.includes(row.review_status) &&
    validShiftId(row.id) && row.id === row.id.toLowerCase() &&
    typeof row.agent_sub === "string" && !!row.agent_sub.trim() &&
    typeof row.started_at === "string" && typeof row.stopped_at === "string" &&
    consistentShiftHours(row);
}

export function reviewDecision(row) {
  // Recheck the same seven fields at the point of use. A missing or unknown
  // state must never fall through to the approve action.
  if (!supervisorShift(row) || !nextReviewVersion(row.review_version)) return null;
  return parseApproval({
    shiftId: row.id, expectedVersion: row.review_version,
    action: row.review_status === "approved" ? "revoke" : "approve"
  });
}

// Keep only a comparison marker, never a replayable request or the
// supervisor's copy of the shift. The view clears it on a scope change.
export function reviewMarker(row) {
  const decision = reviewDecision(row);
  if (!decision) return null;
  return { id: row.id, version: row.review_version, previous: row.review_status, requested: decision.status };
}

export function observeReview(marker, entries, filter = "all") {
  const unavailable = { kind: "unavailable" };
  if (!exact(marker, ["id", "version", "previous", "requested"]) ||
      !validShiftId(marker.id) || marker.id !== marker.id.toLowerCase() ||
      !statuses.includes(marker.previous) ||
      marker.requested !== (marker.previous === "approved" ? "revoked" : "approved")) return unavailable;
  const next = nextReviewVersion(marker.version);
  if (!next) return unavailable;
  const found = findShiftPage(entries, filter, marker.id);
  if (found.kind === "missing") return { kind: "missing" };
  if (found.kind !== "found" || !reviewDecision(found.row)) return unavailable;
  const { review_version: version, review_status: status } = found.row;
  if (BigInt(version) < BigInt(marker.version) ||
      (marker.version === version && marker.previous !== status)) return unavailable;
  // An identical decision by somebody else is indistinguishable here.
  // Only the original authenticated response can confirm the submission.
  const kind = version === marker.version ? "unchanged"
    : version !== next ? "later"
    : status === marker.requested ? "matches" : "different";
  return { kind, version, status, page: found.page, line: found.index + 1 };
}
