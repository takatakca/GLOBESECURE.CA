import { exchangeIncident } from "./incident-exchange.mjs";
import { exact, validReceiptItem } from "./incident-receipt.mjs";
import { journalMatches } from "./shift-incidents.mjs";

function compare(status, data, draft) {
  if (data?.shiftId !== draft.shiftId || data?.attemptId !== draft.attemptId) return "unknown";
  if (status === 409) {
    return exact(data, ["shiftId", "attemptId", "code"]) &&
      data.code === "INCIDENT_SHIFT_CHANGED" ? "shift" : "unknown";
  }
  if (!exact(data, ["shiftId", "attemptId", "incident"])) return "unknown";
  if (data.incident === null) return "pending";
  if (!validReceiptItem(data.incident, true)) return "unknown";
  return journalMatches(data.incident, draft) ? "matched" : "different";
}

export function lookupIncident(draft, options) {
  return exchangeIncident("lookup", draft, compare, options);
}
