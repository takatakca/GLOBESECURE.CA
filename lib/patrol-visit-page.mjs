import { validSiteId as validId } from "./sites.mjs";
import { exact, validInstant, validName } from "./patrol-point-page.mjs";
import { withPatrolDeadline } from "./patrol-deadline.mjs";
import { validPatrolResponse } from "./patrol-response.mjs";

export const VISIT_PAGE_SIZE = 100;
const fields = ["id", "agent_sub", "site_id", "site_name", "label", "visited_at"];
const timeZone = "America/Toronto";
const calendar = new Intl.DateTimeFormat("fr-CA", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit",
});
const timestamp = new Intl.DateTimeFormat("fr-CA", {
  timeZone, year: "numeric", month: "short", day: "numeric", hour: "2-digit",
  minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset",
});

export function validVisitDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function visitDay(instant) {
  const parts = Object.fromEntries(calendar.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
  return parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day;
}

export function formatVisitTime(instant) {
  return timestamp.format(new Date(instant));
}

function validScope(scope) {
  return (scope?.siteId === "" || validId(scope?.siteId)) &&
    Array.isArray(scope.seenIds) && scope.seenIds.every(validId) &&
    (scope.day === undefined || scope.day === "" || validVisitDay(scope.day)) &&
    (scope.before === undefined || (validInstant(scope.before) && (!scope.day || visitDay(scope.before) === scope.day)));
}

export function validPatrolVisitPage(data, scope) {
  if (!validScope(scope) || !exact(data, ["visits", "next_after"]) ||
      !Array.isArray(data.visits) || data.visits.length > VISIT_PAGE_SIZE) return false;
  const seen = new Set(scope.seenIds.map(id => id.toLowerCase()));
  if (seen.size !== scope.seenIds.length) return false;
  let previous = scope.before;
  for (const visit of data.visits) {
    if (!exact(visit, fields) || !validId(visit.id) || seen.has(visit.id.toLowerCase()) ||
        !validId(visit.site_id) || (scope.siteId && visit.site_id !== scope.siteId) ||
        !validName(visit.site_name, 140) || !validName(visit.label, 120) ||
        typeof visit.agent_sub !== "string" || !visit.agent_sub.trim() || visit.agent_sub.length > 200 ||
        !validInstant(visit.visited_at) || (previous && visit.visited_at > previous) ||
        (scope.day && visitDay(visit.visited_at) !== scope.day)) return false;
    // SQL keeps submillisecond precision. Equal JSON instants are allowed.
    previous = visit.visited_at;
    seen.add(visit.id.toLowerCase());
  }
  return data.next_after === null || (data.visits.length === VISIT_PAGE_SIZE &&
    data.next_after === data.visits.at(-1).id);
}

export async function loadPatrolVisits(scope, signal, { request = fetch, clock = globalThis, onDenied } = {}) {
  if (!validScope(scope)) return { kind: "unavailable" };
  const params = new URLSearchParams({ view: "visits" });
  if (scope.siteId) params.set("siteId", scope.siteId);
  if (scope.day) params.set("day", scope.day);
  if (scope.seenIds.length) params.set("after", scope.seenIds.at(-1));
  const result = await withPatrolDeadline(signal, async child => {
    const response = await request("/api/supervision/patrol?" + params, {
      signal: child, cache: "no-store", credentials: "same-origin", mode: "same-origin", redirect: "error",
    });
    if (child.aborted || response.redirected) return null;
    // A denial also invalidates the sensitive parent panel. Do not wait
    // for an error body and never display its contents.
    if ([401, 403].includes(response.status)) return { kind: "denied" };
    if (response.status === 404) return { kind: "stale" };
    if (!validPatrolResponse(response)) return null;
    const page = await response.json();
    if (child.aborted || !validPatrolVisitPage(page, scope)) return null;
    return { kind: "ready", page };
  }, clock);
  if (!signal.aborted && result?.kind === "denied") onDenied?.();
  return result ?? { kind: "unavailable" };
}
