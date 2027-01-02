const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validId = id => typeof id === "string" && uuid.test(id);
export const VISIT_LIMIT = 50;

export function visitHistoryParams(params) {
  if (!params.size) return { legacy: true };
  for (const key of params.keys()) {
    if (!["shiftId", "after"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const shiftId = params.get("shiftId");
  const after = params.get("after");
  if (!validId(shiftId) || (after !== null && !validId(after))) return null;
  return { shiftId, after };
}

export function visitHistoryUrl(shiftId, after) {
  const path = "/api/agent/patrol";
  if (shiftId === null && after === null) return path;
  if (!validId(shiftId) || (after !== null && !validId(after))) return null;
  const params = new URLSearchParams({ shiftId });
  if (after !== null) params.set("after", after);
  return path + "?" + params;
}

// A legacy response cannot serve as proof of a visit on the selected shift.
export function validVisitPage(data, shiftId, after) {
  if (!Array.isArray(data?.visits) || data.visits.length > VISIT_LIMIT) return false;
  const seen = new Set([after]);
  for (const item of data.visits) {
    if (!validId(item?.id) || seen.has(item.id) || typeof item.label !== "string" ||
        typeof item.site_name !== "string" || typeof item.visited_at !== "string" ||
        !Number.isFinite(Date.parse(item.visited_at))) return false;
    seen.add(item.id);
  }
  if (shiftId === null) return after === null && !Object.hasOwn(data, "next_after");
  return validId(shiftId) && (data.next_after === null ||
    (data.visits.length === VISIT_LIMIT && data.next_after === data.visits.at(-1).id));
}
