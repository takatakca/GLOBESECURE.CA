// Browser-only input checks. The server independently validates the code,
// shift, organization and site assignment before recording a visit.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const marker = /^[A-Za-z0-9_-]{32}$/;
const validId = value => typeof value === "string" && uuid.test(value);

export function extractCode(value) {
  if (typeof value !== "string") return "";
  const raw = value.trim();
  if (marker.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (url.origin !== "https://globesecure.ca" || url.username || url.password) return "";
    const codes = url.searchParams.getAll("code");
    if (codes.length === 1 && marker.test(codes[0])) return codes[0];
  } catch {}
  return "";
}

// The detector's result order is not a choice by the agent. Compare the
// decoded marker, so a printed value and its first-party URL count once.
export function patrolFrame(results) {
  let code = "";
  for (const result of results) {
    const candidate = extractCode(result?.rawValue);
    if (!candidate) continue;
    if (code && candidate !== code) return { kind: "ambiguous" };
    code = candidate;
  }
  return code ? { kind: "single", code } : { kind: "empty" };
}

export function patrolShift(data) {
  const shift = data?.active;
  if (shift === null) return null;
  if (!validId(shift?.id) || typeof shift.started_at !== "string" || !Number.isFinite(Date.parse(shift.started_at))) {
    throw new Error("Quart non confirmé.");
  }
  return { id: shift.id, started_at: shift.started_at };
}

export function patrolPayload(raw, shift) {
  const code = extractCode(raw);
  return code && validId(shift?.id) ? { code, shiftId: shift.id } : null;
}

export function visitOutcome(status, body) {
  if (status === 201 && validId(body?.visit?.id)) return "recorded";
  if (status === 409) return body?.reason === "already_recorded" ? "duplicate" : "verify";
  if (status === 403 || status === 401) return "denied";
  if (status === 404 || status === 400) return "invalid";
  return "unknown";
}
