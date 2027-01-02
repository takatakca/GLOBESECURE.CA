export const PAGE_SIZE = 30;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validId = id => typeof id === "string" && uuid.test(id);

export function pendingCursor(params) {
  const values = params.getAll("cursor");
  if (!values.length) return null;
  return values.length === 1 && validId(values[0]) ? values[0] : false;
}

export function pendingPage(rows) {
  const incidents = rows.slice(0, PAGE_SIZE).map(({ id, category, created_at, summary }) =>
    ({ id, category, created_at, summary }));
  return { incidents, nextCursor: rows.length > PAGE_SIZE ? incidents.at(-1).id : null };
}

export function validPendingPage(page, cursor) {
  const rows = page?.incidents;
  if (!Array.isArray(rows) || rows.length > PAGE_SIZE) return false;
  const seen = new Set([cursor]);
  for (const item of rows) {
    if (!validId(item?.id) || seen.has(item.id) || typeof item.category !== "string" ||
        typeof item.created_at !== "string" || !Number.isFinite(Date.parse(item.created_at)) ||
        typeof item.summary !== "string" || !item.summary.trim()) return false;
    seen.add(item.id);
  }
  return page.nextCursor === null || (rows.length === PAGE_SIZE && page.nextCursor === rows.at(-1).id);
}
