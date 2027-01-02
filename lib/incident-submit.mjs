import { exchangeIncident } from "./incident-exchange.mjs";
import { exact, validReceiptItem } from "./incident-receipt.mjs";

const nonBlank = value => typeof value === "string" && !!value.trim();

function outcome(status, data, sent) {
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
