import { matchesAssignmentDay, supervisorListUrl } from "./assignment-day.mjs";
import { validAssignmentReview } from "./assignment-review.mjs";
import { assignmentResponseTime } from "./assignments.mjs";

const fields = ["assignments", "roster", "roster_page", "roster_has_more", "next_after"];
const size = 200;

function exact(row, keys) {
  return row !== null && typeof row === "object" && !Array.isArray(row) &&
    Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key));
}

// The two lists are paged independently. An assignment can legitimately
// refer to someone outside this roster page. Reject the whole response on
// an invalid row so a partial list never masquerades as a complete one.
export function validSupervisorList(page, { path, rosterPage, day }) {
  if (!exact(page, day ? [...fields, "day"] : fields) ||
      !Array.isArray(page.assignments) || page.assignments.length > size ||
      !Array.isArray(page.roster) || page.roster.length > size ||
      !Number.isSafeInteger(rosterPage) || rosterPage < 1 || page.roster_page !== rosterPage ||
      typeof page.roster_has_more !== "boolean" || (page.roster_has_more && page.roster.length !== size) ||
      !matchesAssignmentDay(page, day)) return false;

  const ids = new Set(path);
  let start = -Infinity;
  for (const row of page.assignments) {
    if (!row || typeof row !== "object" || Array.isArray(row)) return false;
    const { created_at, ...assignment } = row;
    if (!validAssignmentReview({ assignment }, row.id, "0") || ids.has(row.id) ||
        !Number.isFinite(assignmentResponseTime(created_at)) || row.agent_sub.trim() !== row.agent_sub) return false;
    // PostgreSQL keeps sub-millisecond precision when ordering. Equal
    // serialized timestamps do not imply that UUIDs are sorted.
    const time = Date.parse(row.starts_at);
    if (time < start) return false;
    start = time;
    ids.add(row.id);
  }
  if (page.next_after !== null && (page.assignments.length !== size ||
      page.next_after !== page.assignments.at(-1).id)) return false;

  const agents = new Set();
  let newest = Infinity;
  for (const row of page.roster) {
    if (!exact(row, ["agent_sub", "registered_at"])) return false;
    const id = row.agent_sub;
    const time = assignmentResponseTime(row.registered_at);
    if (typeof id !== "string" || !id || id.length > 200 || id.trim() !== id ||
        agents.has(id) || !Number.isFinite(time) || time > newest) return false;
    agents.add(id);
    newest = time;
  }
  return true;
}

export async function fetchSupervisorList(query, signal, request = fetch) {
  if (signal.aborted) return null;
  const response = await request(supervisorListUrl(query), {
    cache: "no-store", signal, mode: "same-origin", credentials: "same-origin", redirect: "error",
  });
  if (signal.aborted || response.redirected) return null;
  if (response.status === 401 || response.status === 403) return { denied: true };
  if (response.status === 404) return { missing: true };
  if (response.status !== 200) return null;
  const page = await response.json();
  return !signal.aborted && validSupervisorList(page, query) ? { page } : null;
}
