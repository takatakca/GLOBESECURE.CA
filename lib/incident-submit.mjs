import { exchangeIncident } from "./incident-exchange.mjs";
import { DEFAULT_JSON_BYTES } from "./read-json.mjs";
import { INCIDENT_SIZE_CODE } from "./incidents.mjs";
import { exact, validReceiptItem } from "./incident-receipt.mjs";

const nonBlank = value => typeof value === "string" && !!value.trim();

function outcome(status, data, sent) {
  if (status === 413) {
    const refused = exact(data, ["code", "limit", "error"]) && data.code === INCIDENT_SIZE_CODE &&
      data.limit === DEFAULT_JSON_BYTES && nonBlank(data.error);
    // Older servers emitted only this exact error. Neither form should
    // display the remote message or interpret an unrelated proxy refusal.
    const legacy = exact(data, ["error"]) && data.error === "Demande trop volumineuse.";
    return refused || legacy ? "tooLarge" : "unknown";
  }
  if (status === 400 && exact(data, ["error"]) && nonBlank(data.error)) return "invalid";
  if (data?.shiftId !== sent.shiftId || data?.attemptId !== sent.attemptId) return "unknown";
  if (status === 409) {
    if (!exact(data, ["shiftId", "attemptId", "code", "error"]) || !nonBlank(data.error)) return "unknown";
    if (data.code === "INCIDENT_ATTEMPT_CONFLICT") return "conflict";
    return data.code === "INCIDENT_SHIFT_CHANGED" ? "shift" : "unknown";
  }
  const keys = ["ok", "shiftId", "attemptId", "incident"];
  if (status === 200) keys.push("replayed");
  if (!exact(data, keys) || data.ok !== true || (status === 200 && data.replayed !== true)) return "unknown";
  if (!validReceiptItem(data.incident)) return "unknown";
  return status === 200 ? "replayed" : "created";
}

export function submitIncident(body, options) {
  return exchangeIncident("submit", body, outcome, options);
}

// The browser may have delivered this POST before the page disappeared.
// Remove ownership before abort handlers run. Keep the submitted attempt
// in memory only for the same shift, never the next form's input.
export function retireIncident({ pending, form }, shiftId) {
  if (form.current) form.current.hidden = true;
  const attempt = pending.current;
  pending.current = null;
  if (!attempt) return null;
  attempt.controller.abort();
  return attempt.body.shiftId === shiftId ? attempt.body : null;
}
