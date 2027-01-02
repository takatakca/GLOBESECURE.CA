import { validateRequestDecision } from "./client-requests.mjs";
import { canActOnServicePage, validServicePage } from "./service-page.mjs";
import { instant } from "./service-transport.mjs";

const stages = ["submitted", "acknowledged", "closed"];

// A list refresh, including an empty result after a filtered transition,
// never resolves an uncertain PATCH. Only an explicit read can supply a
// comparison. It still cannot establish who performed the transition.
export function decisionFollowUp(query, current, notice) {
  const decision = validateRequestDecision(notice?.lookup);
  if (!decision || current?.query !== query || current?.signal?.aborted !== false ||
      current.denied || notice.observed?.denied) return null;
  const ready = canActOnServicePage(query, current);
  if (!ready && !(current.expired && query?.path?.length > 1)) return null;
  const { id, status: target } = decision;
  if (ready && !validServicePage(current.page, "/api/supervision/requests", query)) return null;
  const listed = ready && current.page.requests.find(row => row.id === id);
  const { observed } = notice;
  if (!observed) return { target, reference: listed ? id : null };
  if (observed.missing === true) {
    return listed
      ? { target, reference: id, comparison: "appeared", status: listed.status, updatedAt: listed.updated_at }
      : { target, reference: null, comparison: "missing" };
  }
  const { status, updatedAt } = observed;
  if (!stages.includes(status) || !instant(updatedAt)) return null;
  // The queue GET follows the manual read. A later transition can share
  // its serialized millisecond, but neither clock nor stage may go back.
  if (listed && (listed.updated_at !== updatedAt || listed.status !== status)) {
    if (listed.updated_at < updatedAt || stages.indexOf(listed.status) < stages.indexOf(status)) {
      return { target, reference: id, comparison: "inconsistent" };
    }
    return { target, reference: id, comparison: "changed", status: listed.status, updatedAt: listed.updated_at };
  }
  const comparison = status === target ? "matches" :
    status === "closed" ? "advanced" : "different";
  return { target, reference: id, comparison, status, updatedAt };
}
