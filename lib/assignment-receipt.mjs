import { parseAssignment, validAssignmentId } from "./assignments.mjs";
import { parseReschedule, validAssignmentRevision } from "./reschedule.mjs";

const keys = ["id", "agent_sub", "title", "site_id", "site_label", "starts_at", "ends_at", "status"];
const path = "/api/supervision/assignments";

function exact(value, fields) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

// The supervisor form uses a selected active site. Legacy API clients with
// a free-text site label or no revision do not use this form contract.
function prepare(input, siteName, now) {
  if (!input || typeof siteName !== "string" || siteName.trim().length < 3 || siteName.length > 140) return null;
  const editing = Object.hasOwn(input, "assignmentId") || Object.hasOwn(input, "expectedRevision");
  if (editing && !validAssignmentRevision(input.expectedRevision)) return null;
  const parsed = editing ? parseReschedule(input, now) : parseAssignment(input, now);
  if (!parsed?.siteId || parsed.agentSub !== input.agentSub) return null;
  const { agentSub, title, siteId, startsAt, endsAt } = parsed;
  const body = { agentSub, title, siteId, startsAt, endsAt };
  if (editing) {
    body.assignmentId = parsed.assignmentId;
    body.expectedRevision = parsed.expectedRevision;
  }
  return body;
}

// Only retain normalized form fields. The revision belongs to the opened
// record and never denotes a receipt or a newer server version.
export function requestedAssignmentEdit(input, siteName, submittedAt) {
  if (!Number.isFinite(submittedAt)) return null;
  const expected = prepare(input, siteName, submittedAt);
  if (!expected?.assignmentId) return null;
  return {
    id: expected.assignmentId.toLowerCase(), revision: expected.expectedRevision, status: "scheduled",
    agent_sub: expected.agentSub, title: expected.title,
    site_id: expected.siteId.toLowerCase(), site_label: siteName,
    starts_at: expected.startsAt, ends_at: expected.endsAt,
  };
}

export function matchesAssignmentReceipt(input, siteName, status, body, now = Date.now()) {
  const expected = prepare(input, siteName, now);
  if (!expected || status !== (expected.assignmentId ? 200 : 201) ||
      !exact(body, ["assignment"]) || !exact(body.assignment, keys)) return false;
  const row = body.assignment;
  return validAssignmentId(row.id) && (!expected.assignmentId || row.id === expected.assignmentId.toLowerCase()) &&
    row.status === "scheduled" && row.agent_sub === expected.agentSub && row.title === expected.title &&
    row.site_id === expected.siteId.toLowerCase() && row.site_label === siteName &&
    row.starts_at === expected.startsAt && row.ends_at === expected.endsAt;
}

// Freeze the validation instant at submission. A response can arrive after
// the allowed start-time window. An interrupted POST cannot safely be retried.
export async function saveAssignment(input, siteName, signal, {
  request = fetch, clock = globalThis, now = Date.now(),
} = {}) {
  if (signal.aborted) return "aborted";
  const body = prepare(input, siteName, now);
  if (!body) return "invalid";
  const child = new AbortController();
  const abort = () => child.abort();
  const interrupted = new Promise(resolve => {
    child.signal.addEventListener("abort", () => resolve("uncertain"), { once: true });
  });
  signal.addEventListener("abort", abort, { once: true });
  const timer = clock.setTimeout(abort, 15000);
  async function send() {
    const response = await request(body.assignmentId ? path + "/reschedule" : path, {
      method: "POST", signal: child.signal, credentials: "same-origin", mode: "same-origin",
      cache: "no-store", redirect: "error", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (child.signal.aborted || response.redirected) return "uncertain";
    if ([400, 413, 422].includes(response.status)) return "invalid";
    if ([401, 403].includes(response.status)) return "denied";
    if (response.status === 404) return "missing";
    if (response.status === 409) {
      const conflict = await response.json();
      if (body.assignmentId && conflict?.code === "STALE_ASSIGNMENT") return "stale";
      if (body.assignmentId && conflict?.code === "ASSIGNMENT_STARTED") return "started";
      return "conflict";
    }
    if (response.status !== (body.assignmentId ? 200 : 201)) return "uncertain";
    const data = await response.json();
    return !child.signal.aborted && matchesAssignmentReceipt(body, siteName, response.status, data, now)
      ? "saved" : "uncertain";
  }
  try {
    const result = await Promise.race([interrupted, send()]);
    if (signal.aborted) return "aborted";
    return child.signal.aborted ? "uncertain" : result;
  } catch {
    return signal.aborted ? "aborted" : "uncertain";
  } finally {
    clock.clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    child.abort();
  }
}
