import { fitsIncidentRequest, validIncident } from "./incidents.mjs";
import { journalMatches, prepareIncident } from "./shift-incidents.mjs";

// An ordinary submit can retry the original attempt, but it cannot replace
// an uncertain attempt with a different report. Only the separate action
// on a frozen, still-current review can allocate that second key.
export function planIncident(input, previous, approval = null, makeId) {
  const draft = validIncident(input);
  if (!draft?.shiftId || draft.attemptId) return { kind: approval ? "expired" : "invalid" };
  if (!fitsIncidentRequest(draft)) return { kind: "tooLarge" };
  const original = validIncident(previous);
  if (previous && (!original?.attemptId || original.shiftId !== draft.shiftId ||
      original.attemptId !== previous.attemptId || !journalMatches(original, previous))) {
    return { kind: "expired" };
  }
  const changed = previous && !journalMatches(draft, previous);
  if (approval) {
    if (!changed || approval.draft?.shiftId !== draft.shiftId || !journalMatches(draft, approval.draft) ||
        approval.original?.shiftId !== previous.shiftId || approval.original.attemptId !== previous.attemptId ||
        !journalMatches(previous, approval.original)) return { kind: "expired" };
  } else if (changed) {
    return { kind: "review", proposal: { draft, original } };
  }
  try {
    const body = prepareIncident(draft, previous, makeId);
    if (body && !(changed && body.attemptId === previous.attemptId)) return { kind: "send", body };
  } catch {
    // A missing secure key source must never fall back to an unkeyed POST.
  }
  return { kind: "unavailable" };
}
