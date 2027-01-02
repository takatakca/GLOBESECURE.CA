import { createHash } from "node:crypto";

// A name-based UUIDv8 (RFC 9562, Appendix B.2) uses the existing incident
// primary key. Keep the domain and tuple stable across releases. User input
// cannot directly choose a row ID. Neither the summary nor GPS is in the name.
export function incidentAttemptId({ tenant, sub }, shiftId, attemptId) {
  const name = JSON.stringify(["globesecure.incident.v1", tenant, sub, shiftId.toLowerCase(), attemptId.toLowerCase()]);
  const bytes = createHash("sha256").update(name).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
