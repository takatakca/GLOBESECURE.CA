import { createHash } from "node:crypto";

// RFC 9562 UUIDv8. Keep this domain and tuple stable across releases.
// Only the session supplies the scope. The text stays out of the ID so
// reusing a key for a different request can be detected and rejected.
export function serviceRequestId({ tenant, sub }, attemptId) {
  const name = JSON.stringify(["globesecure.client-request.v1", tenant, sub, attemptId.toLowerCase()]);
  const bytes = createHash("sha256").update(name).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
