const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validShiftId(value) {
  return typeof value === "string" && uuid.test(value);
}

// COUNT(*) is a PostgreSQL bigint. Keep the decimal string intact even
// above the largest exact JavaScript integer.
export function validReviewVersion(value) {
  return typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) &&
    (value.length < 19 || value <= "9223372036854775807");
}
export function nextReviewVersion(value) {
  if (!validReviewVersion(value)) return null;
  const next = String(BigInt(value) + 1n);
  return validReviewVersion(next) ? next : null;
}

export function matchesApprovalReceipt(payload, decision) {
  const expected = parseApproval(decision);
  if (!expected || expected.status !== decision.status || !payload || typeof payload !== "object" ||
      Array.isArray(payload) || Object.keys(payload).length !== 4 ||
      !["ok", "shiftId", "status", "reviewVersion"].every(key => Object.hasOwn(payload, key))) return false;
  const next = nextReviewVersion(expected.expectedVersion);
  return next !== null && payload.ok === true && payload.shiftId === expected.shiftId &&
    payload.status === expected.status && payload.reviewVersion === next;
}
export function parseApproval(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  if (!validShiftId(input.shiftId)) return null;
  if (!["approve","revoke"].includes(input.action)) return null;
  if (!validReviewVersion(input.expectedVersion)) return null;
  const note=typeof input.note === "string" ? input.note.trim() : "";
  if(note.length>500)return null;
  return {shiftId:input.shiftId,action:input.action,note,status:input.action==="approve"?"approved":"revoked",
    expectedVersion:input.expectedVersion};
}
